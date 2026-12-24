import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { client, request } from '../drizzle/schema';
import {
  CreateRequestDto,
  RequestFormPrefillDto,
  RequestResponseDto,
} from './request.dto';
import { CommissionAgentService } from '../commission/commission-agent.service';
import { storeRequest } from './request.store';

// The public form: at most this many requests per visitor per window
const RATE_LIMIT = 5;
const RATE_WINDOW_MS = 10 * 60 * 1000;

/** Requests from the website's contact form: each becomes a commission. */
@Injectable()
export class RequestService {
  // Recent requests per visitor (IP), in memory only, never stored
  private readonly recent = new Map<string, number[]>();

  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly agent: CommissionAgentService,
  ) {}

  /**
   * A new request from the website, a commission straight away; the agent
   * works it out in the background, so the visitor never waits for it.
   */
  async create(dto: CreateRequestDto, visitor: string): Promise<void> {
    this.assertNotTooMany(visitor);
    // From a client's own link: theirs
    const owner = dto.clientToken
      ? await this.clientOfToken(dto.clientToken)
      : undefined;
    const { commissionId } = await this.db.transaction((tx) =>
      storeRequest(tx, dto, owner?.id, 'pending'),
    );
    this.agent.start(commissionId);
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

  /** What was sent, for the commission that was made of it. */
  async getById(id: number): Promise<RequestResponseDto> {
    const [row] = await this.db
      .select({
        id: request.id,
        firstName: request.firstName,
        surname: request.surname,
        email: request.email,
        phone: request.phone,
        message: request.message,
        companyName: request.companyName,
        vatNumber: request.vatNumber,
        billingAddress: request.billingAddress,
        location: request.location,
        eventDays: request.eventDays,
        sources: request.sources,
        createdAt: request.createdAt,
      })
      .from(request)
      .where(eq(request.id, id));
    if (!row) throw new NotFoundException('No request with this id exists');
    return {
      ...row,
      eventDays: row.eventDays ?? [],
      sources: row.sources ?? [],
    };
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
}
