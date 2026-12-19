import { Injectable, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, like, or, sql, type SQL } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { referencePost } from '../drizzle/schema';
import { type PageSlice } from '../common/common.dto';
import { text } from '../client/client.format';
import {
  type ContentType,
  PLATFORMS,
  type Platform,
} from '../social/social.constants';
import { type Niche } from '../context/context.constants';
import {
  CreateReferencePostDto,
  ReferenceCountDto,
  ReferencePostDto,
  ReferencePostListDto,
  UpdateReferencePostDto,
} from './reference.dto';

type Row = typeof referencePost.$inferSelect;

export interface ReferenceFilter {
  platform?: Platform;
  // Only those given to the AI
  active?: boolean;
  search?: string;
  slice?: PageSlice | null;
}

// How many per platform the planner gets: the newest active ones
export const REFERENCES_PER_PLATFORM = 15;

/**
 * Reference posts: texts per platform in the tone we want. The AI that
 * writes the captions of suggested posts gets the active ones as examples.
 */
@Injectable()
export class ReferenceService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  async getAll(filter: ReferenceFilter): Promise<ReferencePostListDto> {
    const conditions: SQL[] = [];
    if (filter.platform)
      conditions.push(eq(referencePost.platform, filter.platform));
    if (filter.active) conditions.push(eq(referencePost.active, 1));
    const term = filter.search?.trim();
    if (term) {
      const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        or(
          like(referencePost.title, pattern),
          like(referencePost.caption, pattern),
          like(referencePost.notes, pattern),
        )!,
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;
    const query = this.db
      .select()
      .from(referencePost)
      .where(where)
      .orderBy(
        desc(referencePost.active),
        desc(referencePost.createdAt),
        desc(referencePost.id),
      );
    const rows = filter.slice
      ? await query.limit(filter.slice.limit).offset(filter.slice.offset)
      : await query;
    const [{ total }] = filter.slice
      ? await this.db
          .select({ total: count() })
          .from(referencePost)
          .where(where)
      : [{ total: rows.length }];
    return { items: rows.map(toDto), total };
  }

  /** Per platform: how many there are, and how many go to the AI. */
  async counts(): Promise<ReferenceCountDto[]> {
    const rows = await this.db
      .select({
        platform: referencePost.platform,
        total: count(),
        active: sql<number>`SUM(${referencePost.active})`,
      })
      .from(referencePost)
      .groupBy(referencePost.platform);
    return PLATFORMS.map((platform) => {
      const row = rows.find((r) => r.platform === platform);
      return {
        platform,
        total: row?.total ?? 0,
        active: Number(row?.active ?? 0),
      };
    });
  }

  /** The examples for the AI: per platform the newest active ones. */
  async forPlanner(): Promise<Record<Platform, ReferencePostDto[]>> {
    const rows = await this.db
      .select()
      .from(referencePost)
      .where(eq(referencePost.active, 1))
      .orderBy(desc(referencePost.createdAt), desc(referencePost.id));
    const result = Object.fromEntries(
      PLATFORMS.map((p) => [p, []]),
    ) as unknown as Record<Platform, ReferencePostDto[]>;
    for (const row of rows) {
      const list = result[row.platform as Platform];
      if (list && list.length < REFERENCES_PER_PLATFORM) list.push(toDto(row));
    }
    return result;
  }

  async getById(id: number): Promise<ReferencePostDto> {
    const [row] = await this.db
      .select()
      .from(referencePost)
      .where(eq(referencePost.id, id));
    if (!row)
      throw new NotFoundException('No reference post with this id exists');
    return toDto(row);
  }

  async create(
    dto: CreateReferencePostDto,
    createdBy: number,
  ): Promise<ReferencePostDto> {
    const [{ id }] = await this.db
      .insert(referencePost)
      .values({
        platform: dto.platform,
        caption: dto.caption.trim(),
        niches: dto.niches?.length ? dto.niches : ['general'],
        ...values(dto),
        createdBy,
      })
      .$returningId();
    return this.getById(id);
  }

  async update(
    id: number,
    dto: UpdateReferencePostDto,
  ): Promise<ReferencePostDto> {
    await this.getById(id);
    const changes = values(dto);
    if (dto.platform !== undefined) changes.platform = dto.platform;
    if (dto.caption !== undefined) changes.caption = dto.caption.trim();
    if (dto.niches !== undefined)
      changes.niches = dto.niches.length ? dto.niches : ['general'];
    if (Object.keys(changes).length) {
      await this.db
        .update(referencePost)
        .set(changes)
        .where(eq(referencePost.id, id));
    }
    return this.getById(id);
  }

  async delete(id: number): Promise<void> {
    await this.getById(id);
    await this.db.delete(referencePost).where(eq(referencePost.id, id));
  }
}

function values(
  dto: UpdateReferencePostDto,
): Partial<typeof referencePost.$inferInsert> {
  const changes: Partial<typeof referencePost.$inferInsert> = {};
  if (dto.title !== undefined) changes.title = text(dto.title);
  if (dto.contentType !== undefined)
    changes.contentType = dto.contentType ?? null;
  if (dto.url !== undefined) changes.url = text(dto.url);
  if (dto.own !== undefined) changes.own = dto.own ? 1 : 0;
  if (dto.notes !== undefined) changes.notes = text(dto.notes);
  if (dto.active !== undefined) changes.active = dto.active ? 1 : 0;
  return changes;
}

function toDto(row: Row): ReferencePostDto {
  return {
    id: row.id,
    platform: row.platform as Platform,
    title: row.title,
    caption: row.caption,
    contentType: row.contentType as ContentType | null,
    niches: row.niches as Niche[],
    url: row.url,
    own: Boolean(row.own),
    notes: row.notes,
    active: Boolean(row.active),
    createdAt: row.createdAt,
  };
}
