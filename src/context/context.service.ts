import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  like,
  lt,
  or,
  type SQL,
} from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { contextItem, contextRun, socialPost } from '../drizzle/schema';
import {
  CAPTION_LIMITS,
  CONTENT_TYPES,
  MAX_PHOTOS,
} from '../social/social.constants';
import { BUSINESS, NICHE_OF_CATEGORY, TIMEZONE } from './context.profile';
import { type PageSlice } from '../common/common.dto';
import { text } from '../client/client.format';
import { type ContextConfig, type ServerConfig } from '../config/configuration';
import { ContextAgents } from './context.agents';
import { ReferenceService } from '../reference/reference.service';
import { CalendarService } from '../calendar/calendar.service';
import {
  AGENT_SOURCES,
  type AgentSource,
  type ContextSource,
  EVERY_HOURS,
  NICHES,
  PLATFORMS,
  RETRY_HOURS,
  USEFUL,
} from './context.constants';
import {
  CalendarEntryDto,
  ContextItemDto,
  ContextItemListDto,
  ContextRunDto,
  CreateContextItemDto,
  PlanningContextDto,
  SourceStatusDto,
  UpdateContextItemDto,
} from './context.dto';

type ItemRow = typeof contextItem.$inferSelect;
type RunRow = typeof contextRun.$inferSelect;

export interface ContextFilter {
  source: ContextSource;
  // current: still worth using and not hidden; dismissed: hidden ones
  show?: 'current' | 'dismissed' | 'all';
  minRelevance?: number;
  search?: string;
  slice?: PageSlice | null;
}

// How often the schedule is checked, and the first check after a start
const CHECK_EVERY_MS = 10 * 60_000;
const FIRST_CHECK_MS = 2 * 60_000;
const HOUR = 3_600_000;
// What the reviewing agent gets to see of what we have, to skip duplicates
const KNOWN_TITLES = 150;
// How long an algorithm tip stays in the planning at least
const PLATFORM_TIP_DAYS = 60;

// Today in Belgium: 2027-06-12
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Brussels' }).format(
    new Date(),
  );
const addDays = (date: string, days: number) => {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
};
// The same find (by its title, whatever the case or punctuation) once per source
const fingerprint = (source: string, title: string) =>
  createHash('sha256')
    .update(
      `${source}:${title
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()}`,
    )
    .digest('hex');
// A timestamp column ("2027-06-12 08:00:00", UTC) as ISO
const isoOf = (value: string | null) =>
  value ? `${value.replace(' ', 'T')}${value.endsWith('Z') ? '' : 'Z'}` : null;

/**
 * Context for the social media planning: the agents look on a schedule (or
 * when asked) and their finds are stored with a score; the team adds its own
 * items and pins or hides any of them. With the fixed calendar, all of it is
 * what the planner will get to see.
 */
@Injectable()
export class ContextService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ContextService.name);
  private readonly config: ContextConfig;
  private readonly running = new Set<AgentSource>();
  private timers: NodeJS.Timeout[] = [];

  constructor(
    configService: ConfigService<ServerConfig>,
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly agents: ContextAgents,
    private readonly references: ReferenceService,
    private readonly days: CalendarService,
  ) {
    this.config = configService.get<ContextConfig>('context')!;
  }

  onApplicationBootstrap() {
    if (!this.config.autoRefresh || !this.agents.ready) {
      this.logger.log(
        this.agents.ready
          ? 'Context: no automatic refresh (CONTEXT_AUTO_REFRESH=false)'
          : 'Context: no AI keys, no automatic refresh',
      );
      return;
    }
    // A run left "running" by a stop counts as failed (done at each check,
    // so a missing table, before the migration, never stops the server)
    this.timers.push(setTimeout(() => void this.check(true), FIRST_CHECK_MS));
    this.timers.push(setInterval(() => void this.check(), CHECK_EVERY_MS));
  }

  // One check of the schedule; whatever goes wrong is only logged
  private async check(first = false) {
    try {
      if (first) {
        await this.db
          .update(contextRun)
          .set({ status: 'error', message: 'Interrupted by a restart' })
          .where(eq(contextRun.status, 'running'));
      }
      await this.runDue();
    } catch (error) {
      this.logger.warn(
        `Context schedule: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  onModuleDestroy() {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers = [];
  }

  // ---- Runs ----

  /** Each agent's last run, whether it's looking now and when it looks next. */
  async statuses(): Promise<SourceStatusDto[]> {
    return Promise.all(
      AGENT_SOURCES.map(async (source) => {
        const last = await this.lastRun(source);
        return {
          source,
          running: this.running.has(source),
          everyHours: EVERY_HOURS[source],
          automatic: this.config.autoRefresh && this.agents.ready,
          lastRun: last ? toRunDto(last) : null,
          nextAt: last ? isoOf(this.dueAt(source, last)) : null,
        };
      }),
    );
  }

  /** Starts an agent now (in the background); a conflict when it's already looking. */
  start(source: AgentSource): void {
    if (!this.agents.ready) {
      throw new ConflictException('The AI helper is not set up');
    }
    if (this.running.has(source)) {
      throw new ConflictException('This agent is already looking');
    }
    void this.run(source);
  }

  private async lastRun(source: AgentSource): Promise<RunRow | undefined> {
    const [row] = await this.db
      .select()
      .from(contextRun)
      .where(eq(contextRun.source, source))
      .orderBy(desc(contextRun.startedAt), desc(contextRun.id))
      .limit(1);
    return row;
  }

  // When an agent is due again after `last`: its interval, or sooner after a failure
  private dueAt(source: AgentSource, last: RunRow): string {
    const hours = last.status === 'error' ? RETRY_HOURS : EVERY_HOURS[source];
    const started = new Date(isoOf(last.startedAt)!).getTime();
    return new Date(started + hours * HOUR)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');
  }

  // The agents whose turn it is, one after the other
  private async runDue() {
    for (const source of AGENT_SOURCES) {
      if (this.running.has(source)) continue;
      const last = await this.lastRun(source);
      const due =
        !last || new Date(isoOf(this.dueAt(source, last))!) <= new Date();
      if (due) await this.run(source);
    }
  }

  // One agent looks, the reviewer scores, the new finds are stored
  private async run(source: AgentSource): Promise<void> {
    this.running.add(source);
    let id: number;
    try {
      [{ id }] = await this.db
        .insert(contextRun)
        .values({ source })
        .$returningId();
    } catch (error) {
      this.running.delete(source);
      this.logger.warn(
        `Context ${source}: no run started: ${error instanceof Error ? error.message : error}`,
      );
      return;
    }
    try {
      const day = today();
      const { candidates, model: searcher } = await this.agents.search(
        source,
        day,
      );
      // Not what we already have (the same title), nor the same title twice
      const fresh = await this.withoutKnown(source, candidates);
      const known = await this.db
        .select({ title: contextItem.title })
        .from(contextItem)
        .where(eq(contextItem.source, source))
        .orderBy(desc(contextItem.createdAt))
        .limit(KNOWN_TITLES);
      const { verdicts, model: reviewer } = await this.agents.review(
        fresh,
        known.map((row) => row.title),
        day,
      );

      let added = 0;
      for (const verdict of verdicts) {
        const { candidate } = verdict;
        const result = await this.db
          .insert(contextItem)
          .ignore()
          .values({
            source,
            title: candidate.title,
            summary: text(candidate.summary),
            url: candidate.url,
            sourceName: candidate.sourceName,
            eventDate: candidate.eventDate,
            relevantUntil: usableUntil(
              source,
              verdict.relevantUntil,
              candidate.eventDate,
              day,
            ),
            relevance: verdict.relevance,
            reason: text(verdict.reason),
            platforms: verdict.platforms,
            niches: verdict.niches.length ? verdict.niches : ['general'],
            fingerprint: fingerprint(source, candidate.title),
          });
        added += result[0].affectedRows;
      }

      await this.db
        .update(contextRun)
        .set({
          status: 'ok',
          finishedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
          model: [searcher, reviewer].filter(Boolean).join(' → '),
          found: candidates.length,
          added,
        })
        .where(eq(contextRun.id, id));
      this.logger.log(
        `Context ${source}: ${candidates.length} found, ${added} new`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.db
        .update(contextRun)
        .set({
          status: 'error',
          finishedAt: new Date().toISOString().slice(0, 19).replace('T', ' '),
          message: message.slice(0, 5000),
        })
        .where(eq(contextRun.id, id))
        .catch(() => undefined);
      this.logger.warn(`Context ${source} failed: ${message}`);
    } finally {
      this.running.delete(source);
    }
  }

  private async withoutKnown<T extends { title: string }>(
    source: string,
    candidates: T[],
  ): Promise<T[]> {
    const unique = [
      ...new Map(
        candidates.map((c) => [fingerprint(source, c.title), c]),
      ).entries(),
    ];
    if (!unique.length) return [];
    const stored = await this.db
      .select({ fingerprint: contextItem.fingerprint })
      .from(contextItem)
      .where(
        inArray(
          contextItem.fingerprint,
          unique.map(([key]) => key),
        ),
      );
    const have = new Set(stored.map((row) => row.fingerprint));
    return unique.filter(([key]) => !have.has(key)).map(([, c]) => c);
  }

  // ---- Items ----

  /**
   * The items of a source, a page at a time: pinned first, then the most
   * relevant (events by their date).
   */
  async getAll(filter: ContextFilter): Promise<ContextItemListDto> {
    const conditions: SQL[] = [eq(contextItem.source, filter.source)];
    const show = filter.show ?? 'current';
    if (show === 'dismissed') conditions.push(eq(contextItem.dismissed, 1));
    if (show === 'current') {
      conditions.push(eq(contextItem.dismissed, 0));
      conditions.push(
        or(
          isNull(contextItem.relevantUntil),
          gte(contextItem.relevantUntil, today()),
        )!,
      );
    }
    if (filter.minRelevance) {
      conditions.push(gte(contextItem.relevance, filter.minRelevance));
    }
    const term = filter.search?.trim();
    if (term) {
      const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        or(
          like(contextItem.title, pattern),
          like(contextItem.summary, pattern),
        )!,
      );
    }
    const where = and(...conditions);
    const order =
      filter.source === 'events'
        ? [
            desc(contextItem.pinned),
            asc(contextItem.eventDate),
            desc(contextItem.relevance),
          ]
        : [
            desc(contextItem.pinned),
            desc(contextItem.relevance),
            desc(contextItem.createdAt),
          ];

    const query = this.db
      .select()
      .from(contextItem)
      .where(where)
      .orderBy(...order, asc(contextItem.id));
    const rows = filter.slice
      ? await query.limit(filter.slice.limit).offset(filter.slice.offset)
      : await query;
    const [{ total }] = filter.slice
      ? await this.db.select({ total: count() }).from(contextItem).where(where)
      : [{ total: rows.length }];
    return { items: rows.map(toItemDto), total };
  }

  async getById(id: number): Promise<ContextItemDto> {
    const [row] = await this.db
      .select()
      .from(contextItem)
      .where(eq(contextItem.id, id));
    if (!row)
      throw new NotFoundException('No context item with this id exists');
    return toItemDto(row);
  }

  /** One of the team's own items. */
  async create(dto: CreateContextItemDto): Promise<ContextItemDto> {
    const title = dto.title.trim();
    const [{ id }] = await this.db
      .insert(contextItem)
      .values({
        source: 'manual',
        title,
        summary: text(dto.summary),
        eventDate: dto.eventDate ?? null,
        relevantUntil: dto.yearly ? null : (dto.relevantUntil ?? null),
        relevance: dto.relevance ?? 70,
        platforms: dto.platforms ?? [],
        niches: dto.niches?.length ? dto.niches : ['general'],
        yearly: dto.yearly ? 1 : 0,
        // Your own items may share a title
        fingerprint: fingerprint(`manual-${Date.now()}`, title),
      })
      .$returningId();
    return this.getById(id);
  }

  /** Pin or hide any item; the team's own items can be changed entirely. */
  async update(id: number, dto: UpdateContextItemDto): Promise<ContextItemDto> {
    const item = await this.getById(id);
    const changes: Partial<typeof contextItem.$inferInsert> = {};
    if (dto.pinned !== undefined) changes.pinned = dto.pinned ? 1 : 0;
    if (dto.dismissed !== undefined) changes.dismissed = dto.dismissed ? 1 : 0;
    if (dto.relevance !== undefined) changes.relevance = dto.relevance;
    if (item.source === 'manual') {
      if (dto.title !== undefined) changes.title = dto.title.trim();
      if (dto.summary !== undefined) changes.summary = text(dto.summary);
      if (dto.eventDate !== undefined) changes.eventDate = dto.eventDate;
      if (dto.relevantUntil !== undefined)
        changes.relevantUntil = dto.relevantUntil;
      if (dto.platforms !== undefined) changes.platforms = dto.platforms;
      if (dto.niches !== undefined)
        changes.niches = dto.niches.length ? dto.niches : ['general'];
      if (dto.yearly !== undefined) {
        changes.yearly = dto.yearly ? 1 : 0;
        if (dto.yearly) changes.relevantUntil = null;
      }
    }
    if (Object.keys(changes).length) {
      await this.db
        .update(contextItem)
        .set(changes)
        .where(eq(contextItem.id, id));
    }
    return this.getById(id);
  }

  async delete(id: number): Promise<void> {
    await this.getById(id);
    await this.db.delete(contextItem).where(eq(contextItem.id, id));
  }

  // ---- Calendar ----

  /**
   * The calendar of holidays and special days from today on for `days` days, with the team's own
   * dated items (yearly ones on their next date); undated own items first.
   */
  async calendar(days = 365): Promise<CalendarEntryDto[]> {
    const from = today();
    const to = addDays(from, days);
    const fixed: CalendarEntryDto[] = (await this.days.between(from, to)).map(
      (entry) => ({
        key: `${entry.key}-${entry.date.slice(0, 4)}`,
        date: entry.date,
        title: entry.title,
        summary: entry.summary,
        relevance: entry.relevance,
        niches: entry.niches,
        kind: entry.kind,
        itemId: null,
        yearly: entry.yearly,
      }),
    );
    const own = await this.db
      .select()
      .from(contextItem)
      .where(
        and(eq(contextItem.source, 'manual'), eq(contextItem.dismissed, 0)),
      );
    const mine: CalendarEntryDto[] = [];
    for (const row of own) {
      const date =
        row.yearly && row.eventDate
          ? nextOccurrence(row.eventDate, from)
          : row.eventDate;
      if (date && (date < from || date > to)) continue;
      if (!date && row.relevantUntil && row.relevantUntil < from) continue;
      mine.push({
        key: `item-${row.id}`,
        date,
        title: row.title,
        summary: row.summary ?? '',
        relevance: row.relevance,
        niches: row.niches as CalendarEntryDto['niches'],
        kind: 'own',
        itemId: row.id,
        yearly: Boolean(row.yearly),
      });
    }
    return [...fixed, ...mine].sort((a, b) =>
      (a.date ?? '').localeCompare(b.date ?? ''),
    );
  }

  /**
   * Everything the planner should know for the days `from`–`to`: what's
   * still worth using and useful (or pinned), and the calendar's days.
   */
  async planning(from: string, to: string): Promise<PlanningContextDto> {
    const items = await this.db
      .select()
      .from(contextItem)
      .where(
        and(
          eq(contextItem.dismissed, 0),
          or(eq(contextItem.pinned, 1), gte(contextItem.relevance, USEFUL))!,
          or(
            isNull(contextItem.relevantUntil),
            gte(contextItem.relevantUntil, from),
          )!,
          or(
            isNull(contextItem.eventDate),
            lt(contextItem.eventDate, addDays(to, 1)),
            eq(contextItem.yearly, 1),
          )!,
        ),
      )
      .orderBy(desc(contextItem.pinned), desc(contextItem.relevance));
    const calendar = (
      await this.calendar(Math.max(1, daysBetween(today(), to)))
    ).filter(
      (entry) => !entry.date || (entry.date >= from && entry.date <= to),
    );
    // What's planned already, and the month before: not to repeat it
    const posts = await this.db
      .select()
      .from(socialPost)
      .where(
        and(
          gte(socialPost.plannedAt, `${addDays(from, -30)} 00:00:00`),
          lt(socialPost.plannedAt, `${addDays(to, 1)} 00:00:00`),
        ),
      )
      .orderBy(asc(socialPost.plannedAt), asc(socialPost.id));

    return {
      from,
      to,
      generatedAt: new Date().toISOString(),
      profile: {
        business: BUSINESS,
        timezone: TIMEZONE,
        language: 'nl',
        niches: [...NICHES],
        nicheOfCategory: NICHE_OF_CATEGORY,
        platforms: [...PLATFORMS],
        contentTypes: [...CONTENT_TYPES],
        captionLimits: CAPTION_LIMITS,
        maxPhotos: MAX_PHOTOS,
        usefulFrom: USEFUL,
      },
      items: items.map(toItemDto),
      calendar,
      references: await this.references.forPlanner(),
      posts: posts.map((post) => ({
        id: post.id,
        title: post.title,
        plannedAt: post.plannedAt.slice(0, 16).replace(' ', 'T'),
        status: post.status,
        origin: post.origin,
        platforms: post.platforms,
        contentType: post.contentType,
        commissionId: post.commissionId,
        photoRefs: (post.photos ?? []).map((photo) => photo.ref),
        replaceable:
          post.origin === 'planner' &&
          post.status === 'suggested' &&
          post.updatedAt === post.createdAt,
      })),
    };
  }
}

/**
 * Until when a find is worth using: the reviewer's day, else the day after
 * its event or a month. An algorithm tip stays true a while: two months at least.
 */
function usableUntil(
  source: AgentSource,
  reviewed: string | null,
  eventDate: string | null,
  today: string,
): string {
  const until =
    reviewed ?? (eventDate ? addDays(eventDate, 1) : addDays(today, 30));
  const least =
    source === 'platforms' ? addDays(today, PLATFORM_TIP_DAYS) : today;
  return until < least ? least : until;
}

// The next time a yearly date (its month and day) comes round, from `from` on
function nextOccurrence(date: string, from: string): string {
  const year = Number(from.slice(0, 4));
  const thisYear = `${year}${date.slice(4)}`;
  return thisYear >= from ? thisYear : `${year + 1}${date.slice(4)}`;
}

const daysBetween = (from: string, to: string) =>
  Math.round(
    (new Date(`${to}T00:00:00Z`).getTime() -
      new Date(`${from}T00:00:00Z`).getTime()) /
      86_400_000,
  );

function toItemDto(row: ItemRow): ContextItemDto {
  return {
    id: row.id,
    source: row.source as ContextSource,
    title: row.title,
    summary: row.summary,
    url: row.url,
    sourceName: row.sourceName,
    eventDate: row.eventDate,
    relevantUntil: row.relevantUntil,
    relevance: row.relevance,
    reason: row.reason,
    platforms: row.platforms,
    niches: row.niches as ContextItemDto['niches'],
    yearly: Boolean(row.yearly),
    pinned: Boolean(row.pinned),
    dismissed: Boolean(row.dismissed),
    createdAt: isoOf(row.createdAt)!,
  };
}

function toRunDto(row: RunRow): ContextRunDto {
  return {
    id: row.id,
    status: row.status as ContextRunDto['status'],
    startedAt: isoOf(row.startedAt)!,
    finishedAt: isoOf(row.finishedAt),
    model: row.model,
    found: row.found,
    added: row.added,
    message: row.message,
  };
}
