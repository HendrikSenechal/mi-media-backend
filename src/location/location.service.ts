import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, like, or, type SQL } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { location } from '../drizzle/schema';
import { text } from '../client/client.format';
import {
  CreateLocationDto,
  LocationResponseDto,
  UpdateLocationDto,
} from './location.dto';

type LocationRow = typeof location.$inferSelect;

/** Venues and other places a shoot happens, to pick again later. */
@Injectable()
export class LocationService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /** Active locations by name; `search` looks in name and city. */
  async getAll(search?: string, all = false): Promise<LocationResponseDto[]> {
    const conditions: SQL[] = [];
    if (!all) conditions.push(eq(location.isActive, 1));
    const term = search?.trim();
    if (term) {
      const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        or(like(location.name, pattern), like(location.city, pattern))!,
      );
    }
    const rows = await this.db
      .select()
      .from(location)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(asc(location.name));
    return rows.map(toLocationResponse);
  }

  async getById(id: number): Promise<LocationResponseDto> {
    const [row] = await this.db
      .select()
      .from(location)
      .where(eq(location.id, id));
    if (!row) throw new NotFoundException('No location with this id exists');
    return toLocationResponse(row);
  }

  /** A new location; one from a Google place that's saved already gives that one (active again). */
  async create(dto: CreateLocationDto): Promise<LocationResponseDto> {
    const placeId = text(dto.googlePlaceId);
    if (placeId) {
      const [saved] = await this.db
        .select({ id: location.id, isActive: location.isActive })
        .from(location)
        .where(eq(location.googlePlaceId, placeId));
      if (saved) {
        if (!saved.isActive) {
          await this.db
            .update(location)
            .set({ isActive: 1 })
            .where(eq(location.id, saved.id));
        }
        return this.getById(saved.id);
      }
    }
    const [{ id }] = await this.db
      .insert(location)
      .values({ ...values(dto), name: dto.name.trim() })
      .$returningId();
    return this.getById(id);
  }

  async update(
    id: number,
    dto: UpdateLocationDto,
  ): Promise<LocationResponseDto> {
    await this.getById(id);
    const changes = values(dto);
    if (dto.name !== undefined) changes.name = dto.name.trim();
    if (Object.keys(changes).length) {
      await this.db.update(location).set(changes).where(eq(location.id, id));
    }
    return this.getById(id);
  }
}

// The given fields in their stored form (only those present in `dto`)
function values(dto: UpdateLocationDto): Partial<typeof location.$inferInsert> {
  const changes: Partial<typeof location.$inferInsert> = {};
  for (const key of [
    'street',
    'houseNumber',
    'postalCode',
    'city',
    'googlePlaceId',
    'notes',
  ] as const) {
    if (dto[key] !== undefined) changes[key] = text(dto[key]);
  }
  if (dto.country !== undefined) changes.country = dto.country.toUpperCase();
  if (dto.latitude !== undefined) changes.latitude = dto.latitude;
  if (dto.longitude !== undefined) changes.longitude = dto.longitude;
  if (dto.isActive !== undefined) changes.isActive = dto.isActive ? 1 : 0;
  return changes;
}

export function toLocationResponse(row: LocationRow): LocationResponseDto {
  return {
    id: row.id,
    name: row.name,
    street: row.street,
    houseNumber: row.houseNumber,
    postalCode: row.postalCode,
    city: row.city,
    country: row.country,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    googlePlaceId: row.googlePlaceId,
    notes: row.notes,
    isActive: Boolean(row.isActive),
  };
}
