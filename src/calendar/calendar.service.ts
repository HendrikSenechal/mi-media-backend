import { Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { calendarDay } from '../drizzle/schema';
import { text } from '../client/client.format';
import { localNow } from '../commission/commission.rules';
import {
  type CalendarEntry,
  calendarEntries,
  daysBetween,
  nextDate,
} from './calendar.dates';
import { RULES } from './calendar.days';
import {
  type CalendarDayDto,
  type SaveFixedDayDto,
  type SaveOwnDayDto,
} from './calendar.dto';

/**
 * The calendar of holidays and special days: the social media planner uses
 * it, and so do the prices (each day has its percentage).
 */
@Injectable()
export class CalendarService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  private async entries(): Promise<CalendarEntry[]> {
    return calendarEntries(await this.db.select().from(calendarDay));
  }

  /** Every day on its next date, soonest first; removed ones included. */
  async getAll(): Promise<CalendarDayDto[]> {
    const today = localNow().slice(0, 10);
    return (await this.entries())
      .map(({ on: _on, niches: _niches, ...entry }) => ({
        ...entry,
        date: nextDate({ ...entry, on: _on, niches: _niches }, today),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  /** The days from `from` to `to` (both included). */
  async between(from: string, to: string) {
    return daysBetween(await this.entries(), from, to);
  }

  /** Changes a fixed day, or removes it (hidden). */
  async saveFixed(key: string, dto: SaveFixedDayDto): Promise<void> {
    const rule = RULES.find((one) => one.key === key);
    if (!rule) throw new NotFoundException('No fixed day with this key exists');
    const values = {
      ...fields(dto),
      // Only its first day is here, so it has no price of its own
      percentage: rule.kind === 'season' ? 100 : dto.percentage,
      kind: rule.kind,
      hidden: dto.hidden ? 1 : 0,
    };
    await this.db
      .insert(calendarDay)
      .values({ ruleKey: key, ...values })
      .onDuplicateKeyUpdate({ set: values });
  }

  /** A fixed day as it came again. */
  async resetFixed(key: string): Promise<void> {
    await this.db.delete(calendarDay).where(eq(calendarDay.ruleKey, key));
  }

  async create(dto: SaveOwnDayDto): Promise<void> {
    await this.db.insert(calendarDay).values(ownValues(dto));
  }

  async update(id: number, dto: SaveOwnDayDto): Promise<void> {
    await this.assertOwn(id);
    await this.db
      .update(calendarDay)
      .set(ownValues(dto))
      .where(eq(calendarDay.id, id));
  }

  async remove(id: number): Promise<void> {
    await this.assertOwn(id);
    await this.db.delete(calendarDay).where(eq(calendarDay.id, id));
  }

  private async assertOwn(id: number) {
    const [found] = await this.db
      .select({ id: calendarDay.id })
      .from(calendarDay)
      .where(and(eq(calendarDay.id, id), isNull(calendarDay.ruleKey)));
    if (!found) throw new NotFoundException('No own day with this id exists');
  }
}

const fields = (dto: SaveFixedDayDto | SaveOwnDayDto) => ({
  title: dto.title.trim(),
  summary: text(dto.summary),
  relevance: dto.relevance,
  percentage: dto.percentage,
});

const ownValues = (dto: SaveOwnDayDto) => ({
  ...fields(dto),
  date: dto.date,
  yearly: dto.yearly ? 1 : 0,
  kind: dto.kind,
});
