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

// The months are counted in Belgian time; the clicks are stored in UTC
const TIME_ZONE = 'Europe/Brussels';
const localYearMonth = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
});
function yearAndMonth(date: Date): [number, number] {
  const parts = localYearMonth.formatToParts(date);
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return [part('year'), part('month') - 1];
}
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

    const [year] = yearAndMonth(new Date());
    return {
      resetHour: settings.resetHour,
      price: settings.price,
      total: Number(total),
      today: rows.length,
      todayFrom,
      year,
      monthly: await this.monthly(year),
      recent: rows.map((row) => ({
        id: row.id,
        clickedAt: row.clickedAt,
        clickedBy: row.name
          ? [row.name, row.lastname].filter(Boolean).join(' ')
          : null,
      })),
    };
  }

  // The year's clicks per month. A day extra on both sides covers the
  // hours between UTC and Belgian time; those are sorted out per click.
  private async monthly(year: number): Promise<number[]> {
    const day = 24 * 60 * 60 * 1000;
    const from = new Date(Date.UTC(year, 0, 1) - day);
    const to = new Date(Date.UTC(year + 1, 0, 1) + day);
    const rows = await this.db
      .select({ clickedAt: bacoClick.clickedAt })
      .from(bacoClick)
      .where(
        and(
          gte(bacoClick.clickedAt, toUtcText(from)),
          lt(bacoClick.clickedAt, toUtcText(to)),
        ),
      );

    const months = Array<number>(12).fill(0);
    for (const { clickedAt } of rows) {
      const [clickYear, month] = yearAndMonth(
        new Date(`${clickedAt.replace(' ', 'T')}Z`),
      );
      if (clickYear === year) months[month] += 1;
    }
    return months;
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
