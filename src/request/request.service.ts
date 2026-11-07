import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  count,
  desc,
  eq,
  isNull,
  like,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { type PageSlice } from '../common/common.dto';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { client, commission, request } from '../drizzle/schema';
import { enterpriseNumberFromVat, normalizeVat } from '../client/client.format';
import {
  CreateRequestDto,
  RequestFormPrefillDto,
  RequestResponseDto,
  RequestStatus,
  RequestSuggestionDto,
  UpdateRequestDto,
} from './request.dto';

// The public form: at most this many requests per visitor per window
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000;

export interface RequestFilter {
  status?: RequestStatus | 'all';
  clientId?: number;
  unlinked?: boolean;
  search?: string;
  // One page; without it, all of them
  slice?: PageSlice | null;
}

/** Requests from the website's contact form, linked to clients. */
@Injectable()
export class RequestService {
  // Recent requests per visitor (IP), in memory only, never stored
  private readonly recent = new Map<string, number[]>();

  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /** A new request from the website; a matching client is only suggested. */
  async create(dto: CreateRequestDto, visitor: string): Promise<void> {
    this.assertNotTooMany(visitor);

    const text = (value?: string) => value?.trim() || null;
    const eventDays = (dto.eventDays ?? []).filter((day) => day.start?.trim());
    const location = text(dto.location);
    const email = dto.email.trim().toLowerCase();
    const vatNormalized = normalizeVat(dto.vatNumber);

    // From a client's own link: theirs straight away
    const owner = dto.clientToken
      ? await this.clientOfToken(dto.clientToken)
      : undefined;

    await this.db.insert(request).values({
      type: location || eventDays.length ? 'booking' : 'question',
      firstName: dto.firstName.trim(),
      surname: text(dto.surname),
      email,
      phone: text(dto.phone),
      message: dto.message.trim(),
      companyName: text(dto.companyName),
      vatNumber: text(dto.vatNumber),
      vatNormalized,
      billingAddress: text(dto.billingAddress),
      location,
      eventDays: eventDays.length ? eventDays : null,
      page: text(dto.page),
      language: dto.lang ?? null,
      ...(owner && { clientId: owner.id, linkedBy: 'link' as const }),
    });
  }

  private async clientOfToken(token: string) {
    const [row] = await this.db
      .select()
      .from(client)
      .where(and(eq(client.formToken, token), eq(client.isActive, 1)));
    return row;
  }

  /** What a client's form link fills in: their name, contact and invoicing. */
  async prefill(token: string): Promise<RequestFormPrefillDto> {
    const found = await this.clientOfToken(token);
    if (!found) throw new NotFoundException('This link is no longer valid');
    // "Sofie Janssens": the first word, and the rest
    const person = (
      found.contactName ?? (found.type === 'private' ? found.name : '')
    )
      .trim()
      .split(/\s+/);
    const company = found.type === 'company';
    const street = [found.street, found.houseNumber].filter(Boolean).join(' ');
    const city = [found.postalCode, found.city].filter(Boolean).join(' ');
    return {
      clientName: found.name,
      firstName: person[0] ?? '',
      surname: person.slice(1).join(' '),
      email: found.email ?? '',
      phone: found.telephone ?? '',
      companyName: company ? found.name : '',
      vatNumber:
        company && found.enterpriseNumber ? `BE${found.enterpriseNumber}` : '',
      billingAddress: [street, city].filter(Boolean).join(', '),
    };
  }

  /** Requests, newest first (a page of them, or all). */
  async getAll(
    filter: RequestFilter = {},
  ): Promise<{ items: RequestResponseDto[]; total: number }> {
    const conditions: SQL[] = [];
    if (filter.status && filter.status !== 'all') {
      conditions.push(eq(request.status, filter.status));
    }
    if (filter.clientId !== undefined) {
      conditions.push(eq(request.clientId, filter.clientId));
    }
    if (filter.unlinked) conditions.push(isNull(request.clientId));
    const term = filter.search?.trim();
    if (term) {
      const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        or(
          like(request.firstName, pattern),
          like(request.surname, pattern),
          like(request.email, pattern),
          like(request.companyName, pattern),
          like(request.message, pattern),
        )!,
      );
    }

    const where = conditions.length ? and(...conditions) : undefined;
    const rows = this.query()
      .where(where)
      .orderBy(desc(request.createdAt), desc(request.id));
    if (filter.slice)
      rows.limit(filter.slice.limit).offset(filter.slice.offset);
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(request)
      .where(where);
    return { items: (await rows).map(toResponse), total: Number(total) };
  }

  async getById(id: number): Promise<RequestResponseDto> {
    const [row] = await this.query().where(eq(request.id, id));
    if (!row) throw new NotFoundException('No request with this id exists');
    const response = toResponse(row);
    if (row.request.clientId === null) {
      response.suggestions = await this.suggestClients(row.request);
    }
    return response;
  }

  /** How many requests are still new (the badge in the menu). */
  async countNew(): Promise<number> {
    const [{ count }] = await this.db
      .select({ count: sql<number>`count(*)` })
      .from(request)
      .where(eq(request.status, 'new'));
    return Number(count);
  }

  async update(id: number, dto: UpdateRequestDto): Promise<RequestResponseDto> {
    const current = await this.getById(id);
    const changes: Partial<typeof request.$inferInsert> = {};
    if (dto.status !== undefined) changes.status = dto.status;
    if (dto.clientId !== undefined) {
      if (dto.clientId !== null) await this.assertClient(dto.clientId);
      changes.clientId = dto.clientId;
      // Picking a suggested client keeps why it was suggested
      changes.linkedBy =
        dto.clientId === null
          ? null
          : (current.suggestions.find((c) => c.id === dto.clientId)
              ?.matchedBy ?? 'manual');
    }
    if (Object.keys(changes).length) {
      await this.db.update(request).set(changes).where(eq(request.id, id));
    }
    return this.getById(id);
  }

  async remove(id: number): Promise<void> {
    await this.getById(id);
    await this.db.delete(request).where(eq(request.id, id));
  }

  // The client this request belongs to: by VAT number (enterprise number),
  // else by email when exactly one client has it
  // Clients this request may belong to: the company with its VAT number,
  // and private clients with its email
  private async suggestClients(
    row: typeof request.$inferSelect,
  ): Promise<RequestSuggestionDto[]> {
    const columns = {
      id: client.id,
      name: client.name,
      type: client.type,
      city: client.city,
    };
    const enterpriseNumber = enterpriseNumberFromVat(row.vatNormalized);
    const byVat = enterpriseNumber
      ? await this.db
          .select(columns)
          .from(client)
          .where(
            and(
              eq(client.type, 'company'),
              eq(client.enterpriseNumber, enterpriseNumber),
            ),
          )
      : [];
    const byEmail = await this.db
      .select(columns)
      .from(client)
      .where(
        and(
          eq(client.type, 'private'),
          eq(sql`lower(${client.email})`, row.email.toLowerCase()),
        ),
      )
      .orderBy(client.name)
      .limit(5);
    return [
      ...byVat.map((c) => ({ ...c, matchedBy: 'vat' as const })),
      ...byEmail.map((c) => ({ ...c, matchedBy: 'email' as const })),
    ];
  }

  private async assertClient(id: number) {
    const [found] = await this.db
      .select({ id: client.id })
      .from(client)
      .where(eq(client.id, id));
    if (!found) throw new BadRequestException('No client with this id exists');
  }

  private assertNotTooMany(visitor: string) {
    const now = Date.now();
    const times = (this.recent.get(visitor) ?? []).filter(
      (t) => now - t < RATE_WINDOW_MS,
    );
    if (times.length >= RATE_LIMIT) {
      throw new HttpException(
        'Too many requests, try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    times.push(now);
    this.recent.set(visitor, times);
    // Keep the map small: forget visitors without recent requests
    if (this.recent.size > 1000) {
      for (const [key, list] of this.recent) {
        if (!list.some((t) => now - t < RATE_WINDOW_MS))
          this.recent.delete(key);
      }
    }
  }

  private query() {
    return this.db
      .select({
        request,
        clientName: client.name,
        commissionId: commission.id,
        commissionTitle: commission.title,
      })
      .from(request)
      .leftJoin(client, eq(client.id, request.clientId))
      .leftJoin(commission, eq(commission.requestId, request.id))
      .$dynamic();
  }
}

function toResponse({
  request: row,
  clientName,
  commissionId,
  commissionTitle,
}: {
  request: typeof request.$inferSelect;
  clientName: string | null;
  commissionId: number | null;
  commissionTitle: string | null;
}): RequestResponseDto {
  return {
    ...row,
    eventDays: row.eventDays ?? [],
    client:
      row.clientId !== null && clientName !== null
        ? { id: row.clientId, name: clientName }
        : null,
    commission:
      commissionId !== null
        ? { id: commissionId, title: commissionTitle ?? '' }
        : null,
    suggestions: [],
  };
}
