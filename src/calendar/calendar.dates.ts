// The calendar's days, on their dates: the fixed ones with what was changed
// about them, and the team's own. No database, so it can be tested alone.
import { type Niche } from '../context/context.constants';
import { type calendarDay, type CalendarDayKind } from '../drizzle/schema';
import { type DayRule, HOLIDAY_PERCENTAGE, iso, RULES } from './calendar.days';

type Row = typeof calendarDay.$inferSelect;

/** A day of the calendar, whatever year. */
export interface CalendarEntry {
  key: string;
  id: number | null;
  startDate: string | null;
  yearly: boolean;
  title: string;
  summary: string;
  kind: CalendarDayKind;
  relevance: number;
  niches: Niche[];
  percentage: number;
  hidden: boolean;
  changed: boolean;
  // Its date in a year, none when it doesn't fall in it
  on: (year: number) => string | null;
}

/** The same day in another year; none for 29 February in most of them. */
function sameDay(date: string, year: number): string | null {
  const day = `${year}${date.slice(4)}`;
  const time = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(time.getTime()) && iso(time) === day ? day : null;
}

// A season is only its first day here: its price stays the normal one
const startPercentage = (rule: DayRule) =>
  rule.kind === 'holiday' ? HOLIDAY_PERCENTAGE : 100;

/** Every day of the calendar, from its rows: the removed ones included. */
export function calendarEntries(rows: Row[]): CalendarEntry[] {
  const saved = new Map(rows.map((row) => [row.ruleKey, row]));
  const fixed = RULES.map((rule): CalendarEntry => {
    const row = saved.get(rule.key);
    return {
      key: rule.key,
      id: null,
      startDate: null,
      yearly: true,
      title: row?.title ?? rule.title,
      summary: row ? (row.summary ?? '') : rule.summary,
      kind: rule.kind,
      relevance: row?.relevance ?? rule.relevance,
      niches: rule.niches,
      percentage: row?.percentage ?? startPercentage(rule),
      hidden: Boolean(row?.hidden),
      changed: row !== undefined,
      on: (year) => iso(rule.on(year)),
    };
  });
  const own = rows
    .filter((row) => row.ruleKey === null && row.date !== null)
    .map((row): CalendarEntry => {
      const date = row.date!;
      const first = Number(date.slice(0, 4));
      return {
        key: `own-${row.id}`,
        id: row.id,
        startDate: date,
        yearly: Boolean(row.yearly),
        title: row.title,
        summary: row.summary ?? '',
        kind: row.kind,
        relevance: row.relevance,
        niches: ['general'],
        percentage: row.percentage,
        hidden: false,
        changed: false,
        on: (year) =>
          year === first
            ? date
            : row.yearly && year > first
              ? sameDay(date, year)
              : null,
      };
    });
  return [...fixed, ...own];
}

/** When a day comes next, today included; a past one that doesn't come back: then. */
export function nextDate(entry: CalendarEntry, today: string): string {
  const year = Number(today.slice(0, 4));
  // An own day can start years ahead, and 29 February takes up to eight
  const from = entry.startDate
    ? Math.max(year, Number(entry.startDate.slice(0, 4)))
    : year;
  for (let y = from; y <= from + 8; y++) {
    const date = entry.on(y);
    if (date && date >= today) return date;
  }
  return entry.startDate ?? today;
}

/** The days from `from` to `to` (both included), removed ones left out. */
export function daysBetween(
  entries: CalendarEntry[],
  from: string,
  to: string,
): (CalendarEntry & { date: string })[] {
  const days: (CalendarEntry & { date: string })[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    for (const entry of entries) {
      const date = entry.hidden ? null : entry.on(y);
      if (date && date >= from && date <= to) days.push({ ...entry, date });
    }
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}
