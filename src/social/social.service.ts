import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  like,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { commission, contextItem, socialPost, user } from '../drizzle/schema';
import { type PageSlice } from '../common/common.dto';
import { text } from '../client/client.format';
import {
  CreateSocialPostDto,
  ReplaceSuggestionsDto,
  ReplaceSuggestionsResultDto,
  SocialPostListResponseDto,
  SocialPostResponseDto,
  UpdateSocialPostDto,
} from './social.dto';
import {
  type ContentType,
  type Origin,
  PLATFORMS,
  type Platform,
  type PostStatus,
  type When,
} from './social.constants';

export interface SocialPostFilter {
  // Days, both included (the calendar)
  from?: string;
  to?: string;
  status?: PostStatus;
  platform?: Platform;
  contentType?: ContentType;
  search?: string;
  when?: When;
  slice?: PageSlice | null;
}

type PostRow = {
  post: typeof socialPost.$inferSelect;
  authorName: string | null;
  authorLastname: string | null;
  commissionTitle: string | null;
};

const toDb = (value: string) => `${value.replace('T', ' ')}:00`;
const fromDb = (value: string) => value.slice(0, 16).replace(' ', 'T');
// Today's date in Belgium, for upcoming and past
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Brussels' }).format(
    new Date(),
  );

/** The social media planner's posts. */
@Injectable()
export class SocialService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /**
   * The posts that match, a page at a time (or all of them without a
   * slice). Upcoming ones from soonest, the others from latest; a day range
   * in order.
   */
  async getAll(filter: SocialPostFilter): Promise<SocialPostListResponseDto> {
    const conditions: SQL[] = [];
    const ranged = Boolean(filter.from && filter.to);
    if (ranged) {
      conditions.push(gte(socialPost.plannedAt, `${filter.from} 00:00:00`));
      conditions.push(lte(socialPost.plannedAt, `${filter.to} 23:59:59`));
    } else if (filter.when === 'upcoming' || !filter.when) {
      conditions.push(gte(socialPost.plannedAt, `${today()} 00:00:00`));
    } else if (filter.when === 'past') {
      conditions.push(lt(socialPost.plannedAt, `${today()} 00:00:00`));
    }
    if (filter.status) conditions.push(eq(socialPost.status, filter.status));
    if (filter.contentType) {
      conditions.push(eq(socialPost.contentType, filter.contentType));
    }
    if (filter.platform && PLATFORMS.includes(filter.platform)) {
      conditions.push(
        sql`JSON_CONTAINS(${socialPost.platforms}, JSON_QUOTE(${filter.platform}))`,
      );
    }
    const term = filter.search?.trim();
    if (term) {
      const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        or(like(socialPost.title, pattern), like(socialPost.caption, pattern))!,
      );
    }
    const where = conditions.length ? and(...conditions) : undefined;
    const ascending = ranged || filter.when === 'upcoming' || !filter.when;

    const query = this.selectPosts()
      .where(where)
      .orderBy(
        ascending ? asc(socialPost.plannedAt) : desc(socialPost.plannedAt),
        asc(socialPost.id),
      );
    const rows = filter.slice
      ? await query.limit(filter.slice.limit).offset(filter.slice.offset)
      : await query;
    const [{ total }] = filter.slice
      ? await this.db.select({ total: count() }).from(socialPost).where(where)
      : [{ total: rows.length }];
    return { items: await this.toResponses(rows), total };
  }

  async getById(id: number): Promise<SocialPostResponseDto> {
    const [row] = await this.selectPosts().where(eq(socialPost.id, id));
    if (!row) throw new NotFoundException('No post with this id exists');
    return (await this.toResponses([row]))[0];
  }

  /**
   * The content planner's suggestions for the days from–to. Its earlier
   * suggestions there that nobody touched (still suggested, never changed)
   * make way, so a run can be repeated; those the team changed or took over
   * stay. An album or context item that doesn't exist is left out.
   */
  async replaceSuggestions(
    dto: ReplaceSuggestionsDto,
  ): Promise<ReplaceSuggestionsResultDto> {
    if (dto.to < dto.from) {
      throw new BadRequestException('to must not be before from');
    }
    const albums = await this.existing(
      commission,
      dto.posts
        .map((p) => p.commissionId)
        .filter((id): id is number => Boolean(id)),
    );
    const contexts = await this.existing(
      contextItem,
      dto.posts.flatMap((p) => p.contextItemIds ?? []),
    );

    return this.db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(socialPost)
        .where(
          and(
            eq(socialPost.origin, 'planner'),
            eq(socialPost.status, 'suggested'),
            eq(socialPost.updatedAt, socialPost.createdAt),
            gte(socialPost.plannedAt, `${dto.from} 00:00:00`),
            lte(socialPost.plannedAt, `${dto.to} 23:59:59`),
          ),
        );
      const ids: number[] = [];
      for (const post of dto.posts) {
        const [{ id }] = await tx
          .insert(socialPost)
          .values({
            title: post.title.trim(),
            caption: text(post.caption),
            platforms: post.platforms,
            contentType: post.contentType,
            plannedAt: toDb(post.plannedAt),
            status: 'suggested',
            origin: 'planner',
            commissionId:
              post.commissionId && albums.has(post.commissionId)
                ? post.commissionId
                : null,
            photos: (post.photos ?? []).map((photo) => ({
              ref: photo.ref,
              thumbnailUrl: photo.thumbnailUrl ?? null,
              category: photo.category ?? null,
              score: photo.score ?? null,
            })),
            contextItemIds: (post.contextItemIds ?? []).filter((id) =>
              contexts.has(id),
            ),
            reason: text(post.reason),
            modelVersion: dto.modelVersion,
            createdBy: null,
          })
          .$returningId();
        ids.push(id);
      }
      return { removed: deleted.affectedRows, added: ids.length, ids };
    });
  }

  private async assertAlbum(id: number | null | undefined) {
    if (id && !(await this.existing(commission, [id])).size) {
      throw new BadRequestException('No commission with this id exists');
    }
  }

  // Which of `ids` exist in `table` (by its ID column)
  private async existing(
    table: typeof commission | typeof contextItem,
    ids: number[],
  ): Promise<Set<number>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Set();
    const rows = await this.db
      .select({ id: table.id })
      .from(table)
      .where(inArray(table.id, unique));
    return new Set(rows.map((row) => row.id));
  }

  private selectPosts() {
    return this.db
      .select({
        post: socialPost,
        authorName: user.name,
        authorLastname: user.lastname,
        commissionTitle: commission.title,
      })
      .from(socialPost)
      .leftJoin(user, eq(user.id, socialPost.createdBy))
      .leftJoin(commission, eq(commission.id, socialPost.commissionId))
      .$dynamic();
  }

  // The posts as answers, with the titles of the context they build on
  private async toResponses(rows: PostRow[]): Promise<SocialPostResponseDto[]> {
    const ids = [
      ...new Set(rows.flatMap((row) => row.post.contextItemIds ?? [])),
    ];
    const titles = new Map<number, string>();
    if (ids.length) {
      const items = await this.db
        .select({ id: contextItem.id, title: contextItem.title })
        .from(contextItem)
        .where(inArray(contextItem.id, ids));
      for (const item of items) titles.set(item.id, item.title);
    }
    return rows.map((row) => toResponse(row, titles));
  }

  async create(
    dto: CreateSocialPostDto,
    createdBy: number,
  ): Promise<SocialPostResponseDto> {
    await this.assertAlbum(dto.commissionId);
    const [{ id }] = await this.db
      .insert(socialPost)
      .values({
        title: dto.title.trim(),
        platforms: dto.platforms,
        contentType: dto.contentType,
        plannedAt: toDb(dto.plannedAt),
        ...values(dto),
        createdBy,
        origin: 'manual',
      })
      .$returningId();
    return this.getById(id);
  }

  async update(
    id: number,
    dto: UpdateSocialPostDto,
  ): Promise<SocialPostResponseDto> {
    await this.getById(id);
    await this.assertAlbum(dto.commissionId);
    const changes = values(dto);
    if (dto.title !== undefined) changes.title = dto.title.trim();
    if (dto.platforms !== undefined) changes.platforms = dto.platforms;
    if (dto.contentType !== undefined) changes.contentType = dto.contentType;
    if (dto.plannedAt !== undefined) changes.plannedAt = toDb(dto.plannedAt);
    if (Object.keys(changes).length) {
      await this.db
        .update(socialPost)
        .set(changes)
        .where(eq(socialPost.id, id));
    }
    return this.getById(id);
  }

  async delete(id: number): Promise<void> {
    await this.getById(id);
    await this.db.delete(socialPost).where(eq(socialPost.id, id));
  }
}

// The optional fields in their stored form (only those present in `dto`)
function values(
  dto: UpdateSocialPostDto,
): Partial<typeof socialPost.$inferInsert> {
  const changes: Partial<typeof socialPost.$inferInsert> = {};
  if (dto.caption !== undefined) changes.caption = text(dto.caption);
  if (dto.notes !== undefined) changes.notes = text(dto.notes);
  if (dto.status !== undefined) changes.status = dto.status;
  if (dto.commissionId !== undefined) changes.commissionId = dto.commissionId;
  return changes;
}

function toResponse(
  row: PostRow,
  contextTitles: Map<number, string>,
): SocialPostResponseDto {
  const { post } = row;
  return {
    id: post.id,
    title: post.title,
    caption: post.caption,
    platforms: post.platforms as Platform[],
    contentType: post.contentType as ContentType,
    status: post.status as PostStatus,
    plannedAt: fromDb(post.plannedAt),
    notes: post.notes,
    createdBy:
      post.createdBy !== null && row.authorName !== null
        ? {
            id: post.createdBy,
            name: `${row.authorName} ${row.authorLastname ?? ''}`.trim(),
          }
        : null,
    origin: post.origin as Origin,
    commission:
      post.commissionId !== null && row.commissionTitle !== null
        ? { id: post.commissionId, title: row.commissionTitle }
        : null,
    photos: post.photos ?? [],
    context: (post.contextItemIds ?? [])
      .filter((id) => contextTitles.has(id))
      .map((id) => ({ id, title: contextTitles.get(id)! })),
    reason: post.reason,
    modelVersion: post.modelVersion,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  };
}
