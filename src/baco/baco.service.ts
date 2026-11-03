import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, count, desc, eq, gte, lt } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { bacoClick, bacoSetting, user } from '../drizzle/schema';
import { BacoCountResponseDto, BacoSettingsDto } from './baco.dto';

// Without saved settings: a new day at 8 o'clock, and no price
const DEFAULTS: BacoSettingsDto = { resetHour: 8, price: null };

// The days are counted in Belgian time; the clicks are stored in UTC
const TIME_ZONE = 'Europe/Brussels';
const DAY = 24 * 60 * 60 * 1000;
// The chart's days: the past year, today included
const PAST_DAYS = 365;
const localTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
});
// The date and time in Belgium, as if it were UTC
function asLocalUtc(date: Date): number {
  const parts = localTime.formatToParts(date);
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
  );
}
// When today started: the last time it was resetHour o'clock in Belgium
function dayStart(now: Date, resetHour: number): Date {
  const local = new Date(asLocalUtc(now));
  const start = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() - (local.getUTCHours() < resetHour ? 1 : 0),
    resetHour,
  );
  // Back from Belgian time to UTC, with the offset at that moment
  return new Date(start - (asLocalUtc(new Date(start)) - start));
}
// The Baco day a moment belongs to, as midnight UTC of that date: a day
// runs from resetHour o'clock in Belgium to the next (a Baco at 2 at night
// still counts for the evening before)
function bacoDay(date: Date, resetHour: number): Date {
  const local = new Date(asLocalUtc(date) - resetHour * 60 * 60 * 1000);
  return new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()),
  );
}
// "2026-01-01 00:00:00", as the database writes its UTC timestamps
const toUtcText = (date: Date) =>
  date.toISOString().slice(0, 19).replace('T', ' ');

/** The Baco counter: how many Baco's Mirco drank, one click per glass. */
@Injectable()
export class BacoService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  async get(): Promise<BacoCountResponseDto> {
    const settings = await this.getSettings();
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(bacoClick);
    // Today's clicks, all of them
    const todayFrom = toUtcText(dayStart(new Date(), settings.resetHour));
    const rows = await this.db
      .select({
        id: bacoClick.id,
        clickedAt: bacoClick.clickedAt,
        name: user.name,
        lastname: user.lastname,
      })
      .from(bacoClick)
      .leftJoin(user, eq(user.id, bacoClick.clickedBy))
      .where(gte(bacoClick.clickedAt, todayFrom))
      .orderBy(desc(bacoClick.id));

    const today = bacoDay(new Date(), settings.resetHour);
    const year = today.getUTCFullYear();
    // The past year: today and the 364 days before it
    const first = new Date(today.getTime() - (PAST_DAYS - 1) * DAY);
    const thisYear = new Date(Date.UTC(year, 0, 1));
    const daysThisYear = (Date.UTC(year + 1, 0, 1) - thisYear.getTime()) / DAY;
    return {
      resetHour: settings.resetHour,
      price: settings.price,
      total: Number(total),
      today: rows.length,
      todayFrom,
      year,
      yearCount: (
        await this.perDay(thisYear, daysThisYear, settings.resetHour)
      ).reduce((sum, n) => sum + n, 0),
      dailyFrom: first.toISOString().slice(0, 10),
      daily: await this.perDay(first, PAST_DAYS, settings.resetHour),
      recent: rows.map((row) => ({
        id: row.id,
        clickedAt: row.clickedAt,
        clickedBy: row.name
          ? [row.name, row.lastname].filter(Boolean).join(' ')
          : null,
      })),
    };
  }

  // The clicks per Baco day for `days` days from `first` (midnight UTC of
  // that date). A day or two extra on both sides covers the hours between
  // UTC, Belgian time and the reset hour; those are sorted out per click.
  private async perDay(
    first: Date,
    days: number,
    resetHour: number,
  ): Promise<number[]> {
    const from = new Date(first.getTime() - DAY);
    const to = new Date(first.getTime() + (days + 2) * DAY);
    const rows = await this.db
      .select({ clickedAt: bacoClick.clickedAt })
      .from(bacoClick)
      .where(
        and(
          gte(bacoClick.clickedAt, toUtcText(from)),
          lt(bacoClick.clickedAt, toUtcText(to)),
        ),
      );

    const counts = Array<number>(days).fill(0);
    for (const { clickedAt } of rows) {
      const day = bacoDay(
        new Date(`${clickedAt.replace(' ', 'T')}Z`),
        resetHour,
      );
      const index = (day.getTime() - first.getTime()) / DAY;
      if (index >= 0 && index < days) counts[index] += 1;
    }
    return counts;
  }

  async getSettings(): Promise<BacoSettingsDto> {
    const [row] = await this.db
      .select({ resetHour: bacoSetting.resetHour, price: bacoSetting.price })
      .from(bacoSetting)
      .limit(1);
    return row ?? DEFAULTS;
  }

  /** Saves the reset hour and price: the one row, made the first time. */
  async saveSettings(dto: BacoSettingsDto): Promise<BacoSettingsDto> {
    const values = { resetHour: dto.resetHour, price: dto.price ?? null };
    const [row] = await this.db
      .select({ id: bacoSetting.id })
      .from(bacoSetting)
      .limit(1);
    if (row) {
      await this.db
        .update(bacoSetting)
        .set(values)
        .where(eq(bacoSetting.id, row.id));
    } else {
      await this.db.insert(bacoSetting).values(values);
    }
    return this.getSettings();
  }

  /** One more Baco, now, by this account. */
  async click(userId: number): Promise<BacoCountResponseDto> {
    await this.db.insert(bacoClick).values({ clickedBy: userId });
    return this.get();
  }

  /** Takes back one of today's Baco's, whoever counted it. */
  async remove(id: number): Promise<BacoCountResponseDto> {
    const [row] = await this.db
      .select({ clickedAt: bacoClick.clickedAt })
      .from(bacoClick)
      .where(eq(bacoClick.id, id));
    if (!row) throw new NotFoundException('Baco not found');
    const { resetHour } = await this.getSettings();
    const todayFrom = toUtcText(dayStart(new Date(), resetHour));
    if (row.clickedAt < todayFrom) {
      throw new ForbiddenException("Only today's Baco's can be removed");
    }
    await this.db.delete(bacoClick).where(eq(bacoClick.id, id));
    return this.get();
  }
}
