import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  eq,
  isNull,
  like,
  ne,
  or,
  type SQL,
} from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { client, commission, request, user } from '../drizzle/schema';
import {
  AddressSuggestionDto,
  ClientResponseDto,
  CreateClientRequestDto,
  UpdateClientRequestDto,
} from './client.dto';
import {
  normalizeEnterpriseNumber,
  normalizeTelephone,
  normalizeWebsite,
  text,
} from './client.format';
import { type PageSlice } from '../common/common.dto';

// Address suggestions: Photon (OpenStreetMap), free and without a key, with
// results near Gent first
const PHOTON_URL = 'https://photon.komoot.io/api/';
const PHOTON_REVERSE_URL = 'https://photon.komoot.io/reverse';
const PHOTON_BIAS = { lat: '51.05', lon: '3.72' };
const PHOTON_TIMEOUT_MS = 6000;
const USER_AGENT = 'MircoPhoto-webapp/1.0 (+https://www.mircophoto.com)';

export type ClientFilter = 'active' | 'inactive' | 'all';

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    district?: string;
    locality?: string;
    countrycode?: string;
    type?: string;
  };
}

/** The webapp's clients: companies and private persons, with their address. */
@Injectable()
export class ClientService {
  private readonly logger = new Logger(ClientService.name);

  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /** Clients by name (a page of them, or all); `search` looks in name, contact, email and city. */
  async getAll(
    search?: string,
    filter: ClientFilter = 'active',
    slice: PageSlice | null = null,
  ): Promise<{ items: ClientResponseDto[]; total: number }> {
    const conditions: SQL[] = [];
    if (filter !== 'all') {
      conditions.push(eq(client.isActive, filter === 'active' ? 1 : 0));
    }
    const term = search?.trim();
    if (term) {
      const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        or(
          like(client.name, pattern),
          like(client.contactName, pattern),
          like(client.email, pattern),
          like(client.city, pattern),
        )!,
      );
    }

    const where = conditions.length ? and(...conditions) : undefined;
    const rows = this.query()
      .where(where)
      .orderBy(asc(client.name), asc(client.id));
    if (slice) rows.limit(slice.limit).offset(slice.offset);
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(client)
      .where(where);
    return { items: (await rows).map(toResponse), total: Number(total) };
  }

  async getById(id: number): Promise<ClientResponseDto> {
    const [row] = await this.query().where(eq(client.id, id));
    if (!row) throw new NotFoundException('No client with this id exists');
    return toResponse(row);
  }

  async create(
    dto: CreateClientRequestDto,
    createdBy: number,
  ): Promise<ClientResponseDto> {
    const values = await this.values(dto);
    const [{ id }] = await this.db
      .insert(client)
      .values({ ...values, type: dto.type, name: dto.name.trim(), createdBy })
      .$returningId();

    // Made from a request ("Klant aanmaken"): that request is now theirs
    if (dto.requestId !== undefined) {
      await this.db
        .update(request)
        .set({ clientId: id, linkedBy: 'manual' })
        .where(eq(request.id, dto.requestId));
    }
    await this.linkRequests(id);
    return this.getById(id);
  }

  async update(
    id: number,
    dto: UpdateClientRequestDto,
  ): Promise<ClientResponseDto> {
    await this.getById(id);
    const values = await this.values(dto, id);
    if (dto.type !== undefined) values.type = dto.type;
    if (dto.name !== undefined) values.name = dto.name.trim();

    if (Object.keys(values).length) {
      await this.db.update(client).set(values).where(eq(client.id, id));
    }
    if (values.enterpriseNumber || values.email) await this.linkRequests(id);
    return this.getById(id);
  }

  // Requests from the website without a client that belong to this one: by
  // VAT number first, then by email (only when no other client has it)
  private async linkRequests(id: number) {
    const [own] = await this.db
      .select({
        email: client.email,
        enterpriseNumber: client.enterpriseNumber,
      })
      .from(client)
      .where(eq(client.id, id));
    if (!own) return;

    if (own.enterpriseNumber) {
      await this.db
        .update(request)
        .set({ clientId: id, linkedBy: 'vat' })
        .where(
          and(
            isNull(request.clientId),
            eq(request.vatNormalized, `BE${own.enterpriseNumber}`),
          ),
        );
    }
    if (own.email) {
      const sharing = await this.db
        .select({ id: client.id })
        .from(client)
        .where(eq(client.email, own.email))
        .limit(2);
      if (sharing.length === 1) {
        await this.db
          .update(request)
          .set({ clientId: id, linkedBy: 'email' })
          .where(and(isNull(request.clientId), eq(request.email, own.email)));
      }
    }
  }

  async remove(id: number): Promise<void> {
    await this.getById(id);
    const [withCommission] = await this.db
      .select({ id: commission.id })
      .from(commission)
      .where(eq(commission.clientId, id))
      .limit(1);
    if (withCommission) {
      throw new ConflictException(
        'This client has commissions: delete those first or set the client inactive',
      );
    }
    await this.db.delete(client).where(eq(client.id, id));
  }

  /** Address suggestions while typing, each with its coordinates. */
  async searchAddress(query: string): Promise<AddressSuggestionDto[]> {
    const q = query.trim();
    if (q.length < 3) return [];

    const params = new URLSearchParams({ q, limit: '6', ...PHOTON_BIAS });
    // Addresses and streets, not cities or points of interest
    params.append('layer', 'house');
    params.append('layer', 'street');

    const features = await this.photon(`${PHOTON_URL}?${params}`);
    const seen = new Set<string>();
    return features
      .map(toSuggestion)
      .filter((s) => (seen.has(s.label) ? false : seen.add(s.label)));
  }

  /** The nearest address to a point, keeping the point itself; null when there's none. */
  async reverseAddress(
    latitude: number,
    longitude: number,
  ): Promise<AddressSuggestionDto | null> {
    const params = new URLSearchParams({
      lat: String(latitude),
      lon: String(longitude),
      limit: '1',
    });
    const [feature] = await this.photon(`${PHOTON_REVERSE_URL}?${params}`);
    if (!feature) return null;
    return { ...toSuggestion(feature), latitude, longitude };
  }

  private async photon(url: string): Promise<PhotonFeature[]> {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(PHOTON_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`Photon answered ${res.status}`);
      return ((await res.json()) as { features: PhotonFeature[] }).features;
    } catch (error) {
      this.logger.warn(`Address search failed: ${String(error)}`);
      throw new ServiceUnavailableException(
        'The address search is not available right now',
      );
    }
  }

  // A client with the name of whoever added it
  private query() {
    return this.db
      .select({
        client,
        creatorName: user.name,
        creatorLastname: user.lastname,
      })
      .from(client)
      .leftJoin(user, eq(user.id, client.createdBy))
      .$dynamic();
  }

  // The given fields in their stored form (only those present in `dto`)
  private async values(
    dto: UpdateClientRequestDto,
    id?: number,
  ): Promise<Partial<typeof client.$inferInsert>> {
    const values: Partial<typeof client.$inferInsert> = {};
    const set = <K extends keyof typeof values>(
      key: K,
      value: (typeof values)[K] | undefined,
    ) => {
      if (value !== undefined) values[key] = value;
    };

    set(
      'contactName',
      dto.contactName === undefined ? undefined : text(dto.contactName),
    );
    set(
      'email',
      dto.email === undefined
        ? undefined
        : (text(dto.email)?.toLowerCase() ?? null),
    );
    set(
      'telephone',
      dto.telephone === undefined
        ? undefined
        : normalizeTelephone(dto.telephone),
    );
    set('street', dto.street === undefined ? undefined : text(dto.street));
    set(
      'houseNumber',
      dto.houseNumber === undefined ? undefined : text(dto.houseNumber),
    );
    set(
      'postalCode',
      dto.postalCode === undefined ? undefined : text(dto.postalCode),
    );
    set('city', dto.city === undefined ? undefined : text(dto.city));
    set('country', dto.country?.toUpperCase());
    set('latitude', dto.latitude);
    set('longitude', dto.longitude);
    set(
      'website',
      dto.website === undefined ? undefined : normalizeWebsite(dto.website),
    );
    set('notes', dto.notes === undefined ? undefined : text(dto.notes));
    set(
      'isActive',
      dto.isActive === undefined ? undefined : dto.isActive ? 1 : 0,
    );

    if (dto.enterpriseNumber !== undefined) {
      const number = normalizeEnterpriseNumber(dto.enterpriseNumber);
      if (number) await this.assertEnterpriseNumberFree(number, id);
      values.enterpriseNumber = number;
    }
    return values;
  }

  private async assertEnterpriseNumberFree(number: string, exceptId?: number) {
    const [taken] = await this.db
      .select({ id: client.id, name: client.name })
      .from(client)
      .where(
        exceptId === undefined
          ? eq(client.enterpriseNumber, number)
          : and(eq(client.enterpriseNumber, number), ne(client.id, exceptId)),
      );
    if (taken) {
      throw new ConflictException(
        `This enterprise number already belongs to ${taken.name}`,
      );
    }
  }
}

type ClientRow = {
  client: typeof client.$inferSelect;
  creatorName: string | null;
  creatorLastname: string | null;
};

function toResponse({
  client: row,
  creatorName,
  creatorLastname,
}: ClientRow): ClientResponseDto {
  return {
    ...row,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    isActive: Boolean(row.isActive),
    createdBy:
      row.createdBy !== null && creatorName !== null
        ? {
            id: row.createdBy,
            name: creatorName,
            lastname: creatorLastname ?? '',
          }
        : null,
  };
}

function toSuggestion({
  geometry,
  properties: p,
}: PhotonFeature): AddressSuggestionDto {
  const street = p.street ?? (p.type === 'street' ? p.name : undefined) ?? null;
  const city = p.city ?? p.locality ?? p.district ?? null;
  const line1 = [street, p.housenumber].filter(Boolean).join(' ');
  const line2 = [p.postcode, city].filter(Boolean).join(' ');
  return {
    label: [line1, line2].filter(Boolean).join(', ') || p.name || '',
    street,
    houseNumber: p.housenumber ?? null,
    postalCode: p.postcode ?? null,
    city,
    country: (p.countrycode ?? 'BE').toUpperCase(),
    longitude: geometry.coordinates[0],
    latitude: geometry.coordinates[1],
  };
}
