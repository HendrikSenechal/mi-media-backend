import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import {
  assignment,
  assignmentPeriod,
  commission,
  cost,
  fiscalQuarter,
  user,
} from '../drizzle/schema';
import { costFigures } from '../cost/cost.figures';
import { FiscalYearDto } from './fiscal.dto';

// The fiscal year is the calendar year, in four quarters. A cost is booked on
// its booking day (else its document's day), a commission on the day its last
// period ends: the work is done then, so its VAT is due in that quarter (a job
// from 31/12 to 01/01 is the new year's).

export interface Quarter {
  year: number;
  quarter: number;
}

// "2026-11-06" -> Q4 2026
export const quarterOf = (day: string): Quarter => ({
  year: Number(day.slice(0, 4)),
  quarter: Math.ceil(Number(day.slice(5, 7)) / 3),
});

/**
 * The day a period ending then counts for: "2027-01-01T03:00" is 1 January,
 * "2027-01-01T00:00" still 31 December.
 */
export function dayOfEnd(end: string): string {
  if (!end.slice(11).startsWith('00:00')) return end.slice(0, 10);
  const day = new Date(`${end.slice(0, 10)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

// Quarters in order: Q4 2025 < Q1 2026
const rank = ({ year, quarter }: Quarter) => year * 4 + quarter - 1;
const fromRank = (n: number): Quarter => ({
  year: Math.floor(n / 4),
  quarter: (n % 4) + 1,
});
export const quarterLabel = ({ year, quarter }: Quarter) =>
  `Q${quarter} ${year}`;

/** The day a cost is booked on. */
export const costDay = sql<string>`COALESCE(${cost.bookingDate}, ${cost.date})`;

/**
 * The day a commission is booked on: the end of its last period (one ending
 * at midnight on the day before), null without periods.
 */
export const commissionDay = sql<
  string | null
>`(SELECT DATE(MAX(${assignmentPeriod.endAt}) - INTERVAL 1 SECOND) FROM ${assignmentPeriod} INNER JOIN ${assignment} ON ${assignment.id} = ${assignmentPeriod.assignmentId} WHERE ${assignment.commissionId} = ${commission.id})`;

// The commissions whose assignments count as revenue
export const COUNTED_STATUSES = ['confirmed', 'done'] as const;

// Today in Belgian time
const today = () =>
  new Date()
    .toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' })
    .slice(0, 10);

const cents = (value: number) => Math.round(value * 100) / 100;

@Injectable()
export class FiscalService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /**
   * Throws when one of these days lies in a closed quarter: what's booked
   * there can't be added, changed or removed. Every quarter up to the last
   * closed one counts as closed.
   */
  async assertOpen(...days: (string | null | undefined)[]): Promise<void> {
    const last = await this.lastClosed();
    if (!last) return;
    for (const day of days) {
      if (day && rank(quarterOf(day)) <= rank(last)) {
        throw new ConflictException(
          `${quarterLabel(quarterOf(day))} is closed`,
        );
      }
    }
  }

  /** A test for whether a day lies in a closed quarter, for a list of them. */
  async closedTest(): Promise<(day: string | null | undefined) => boolean> {
    const last = await this.lastClosed();
    return (day) => Boolean(day && last && rank(quarterOf(day)) <= rank(last));
  }

  /**
   * Every fiscal year from the first with costs or commissions up to this
   * one (or later, when something's booked then), newest first: per quarter
   * its revenue, costs and VAT, and whether it's closed.
   */
  async overview(): Promise<FiscalYearDto[]> {
    const revenue = await this.db
      .select({ amount: assignment.amount, day: commissionDay })
      .from(assignment)
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .where(
        and(
          inArray(commission.status, [...COUNTED_STATUSES]),
          ne(assignment.status, 'cancelled'),
        ),
      );
    const costs = await this.db
      .select({
        day: costDay,
        amount: cost.amount,
        amountIncludesVat: cost.amountIncludesVat,
        vatRate: cost.vatRate,
        professionalUse: cost.professionalUse,
        vatDeduction: cost.vatDeduction,
        validVatInvoice: cost.validVatInvoice,
      })
      .from(cost);
    const closed = await this.db
      .select({
        year: fiscalQuarter.year,
        quarter: fiscalQuarter.quarter,
        closedAt: fiscalQuarter.closedAt,
        name: user.name,
        lastname: user.lastname,
      })
      .from(fiscalQuarter)
      .leftJoin(user, eq(user.id, fiscalQuarter.closedBy));

    const current = quarterOf(today());
    const ranks = [
      ...revenue.map((r) => r.day),
      ...costs.map((c) => c.day),
    ]
      .filter((day): day is string => Boolean(day))
      .map((day) => rank(quarterOf(day)));
    const first = Math.min(rank(current), ...ranks);
    const lastYear = Math.max(
      current.year,
      ...ranks.map((n) => fromRank(n).year),
    );
    const lastClosed = Math.max(-1, ...closed.map(rank));
    // In order: the one after the last closed, or else the first with data
    const next = lastClosed >= 0 ? lastClosed + 1 : first;

    const years: FiscalYearDto[] = [];
    for (let year = lastYear; year >= fromRank(first).year; year--) {
      const quarters = [1, 2, 3, 4].map((quarter) => {
        const n = rank({ year, quarter });
        const inQuarter = <T extends { day: string | null }>(rows: T[]) =>
          rows.filter((r) => r.day && rank(quarterOf(r.day)) === n);
        const figures = inQuarter(costs).map(costFigures);
        const row = closed.find((c) => rank(c) === n);
        return {
          quarter,
          revenue: cents(
            inQuarter(revenue).reduce((s, r) => s + Number(r.amount ?? 0), 0),
          ),
          costs: cents(figures.reduce((s, f) => s + f.businessCost, 0)),
          deductibleVat: cents(
            figures.reduce((s, f) => s + f.deductibleVat, 0),
          ),
          closed: n <= lastClosed,
          closedAt: row?.closedAt ?? null,
          closedBy: row?.name
            ? [row.name, row.lastname].filter(Boolean).join(' ')
            : null,
          // Only once it's over
          canClose: n === next && n < rank(current),
          // The last closed one, unless that closed its year
          canReopen: n === lastClosed && quarter !== 4,
        };
      });
      years.push({ year, closed: quarters[3].closed, quarters });
    }
    return years;
  }

  /** Closes the next quarter in line; the fourth closes its year. */
  async close(which: Quarter, userId: number): Promise<void> {
    const year = (await this.overview()).find((y) => y.year === which.year);
    if (!year?.quarters.find((q) => q.quarter === which.quarter)?.canClose) {
      throw new BadRequestException(
        `${quarterLabel(which)} can't be closed now: quarters close in order, once they're over`,
      );
    }
    await this.db.insert(fiscalQuarter).values({ ...which, closedBy: userId });
  }

  /** Opens the last closed quarter again (not one that closed its year). */
  async reopen(which: Quarter): Promise<void> {
    const last = await this.lastClosed();
    if (!last || rank(last) !== rank(which) || which.quarter === 4) {
      throw new BadRequestException(
        `${quarterLabel(which)} can't be reopened: only the last closed quarter of a year that's still open`,
      );
    }
    await this.db
      .delete(fiscalQuarter)
      .where(
        and(
          eq(fiscalQuarter.year, which.year),
          eq(fiscalQuarter.quarter, which.quarter),
        ),
      );
  }

  private async lastClosed(): Promise<Quarter | null> {
    const [row] = await this.db
      .select({ year: fiscalQuarter.year, quarter: fiscalQuarter.quarter })
      .from(fiscalQuarter)
      .orderBy(desc(fiscalQuarter.year), desc(fiscalQuarter.quarter))
      .limit(1);
    return row ?? null;
  }
}
