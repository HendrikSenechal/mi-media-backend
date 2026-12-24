// The prices the agent works with: what earlier jobs or the standard rates
// say, and what holidays make of it. No database and no AI, so an answer of
// the AI can never land outside of what's reasonable here.

interface Period {
  startAt: string;
  endAt: string;
}

/** An earlier job of the same kind. */
export interface EarlierJob {
  amount: number;
  // 0 when it has no days
  hours: number;
  // Whether the client agreed to it: an open offer is neither
  outcome: 'accepted' | 'open' | 'declined';
  sameClient: boolean;
  // On a day with another percentage: no measure for a normal price
  special: boolean;
}

export interface PriceRange {
  lowest: number;
  middle: number;
  highest: number;
  // How many earlier jobs it comes from
  jobs: number;
}

const time = (value: string) => Date.parse(`${value.slice(0, 16)}:00Z`);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** All the periods' hours together. */
export const hoursOf = (periods: Period[]): number =>
  periods.reduce(
    (sum, p) => sum + Math.max(0, time(p.endAt) - time(p.startAt)),
    0,
  ) / HOUR;

/**
 * What the days make of the price, in percent, by the hours on each: a party
 * from 20:00 on 31 December to 02:00 counts two hours as New Year's Day.
 * With several on one day the highest counts.
 */
export function dayPercentage(
  periods: Period[],
  days: { date: string; title: string; percentage: number }[],
): {
  percentage: number;
  holidays: { title: string; percentage: number }[];
} {
  const special = new Map<string, { title: string; percentage: number }>();
  for (const { date, title, percentage } of days) {
    const other = special.get(date);
    if (percentage === 100 || (other && other.percentage >= percentage)) {
      continue;
    }
    special.set(date, { title, percentage });
  }
  let hours = 0;
  let weighed = 0;
  const holidays = new Map<string, number>();
  for (const period of periods) {
    const end = time(period.endAt);
    let from = time(period.startAt);
    while (from < end) {
      const midnight = Math.floor(from / DAY) * DAY + DAY;
      const to = Math.min(end, midnight);
      const day = special.get(new Date(from).toISOString().slice(0, 10));
      const part = (to - from) / HOUR;
      hours += part;
      weighed += part * (day?.percentage ?? 100);
      if (day) holidays.set(day.title, day.percentage);
      from = to;
    }
  }
  return {
    percentage: hours ? Math.round(weighed / hours) : 100,
    holidays: [...holidays].map(([title, percentage]) => ({
      title,
      percentage,
    })),
  };
}

// The value a share of the way through the sorted ones (0.5: the middle)
function at(sorted: number[], share: number): number {
  const place = (sorted.length - 1) * share;
  const low = Math.floor(place);
  const high = Math.ceil(place);
  return sorted[low] + (sorted[high] - sorted[low]) * (place - low);
}

// Twice as long costs less than twice as much
const LONGER = 0.7;
// How far above what clients agreed to before a price may go
const STRETCH = 1.15;

/** What an earlier job would have cost with these hours. */
export const scaled = (job: EarlierJob, hours: number): number =>
  job.hours && hours ? job.amount * (hours / job.hours) ** LONGER : job.amount;

/**
 * Between what and what the price of a job of `hours` belongs, from earlier
 * ones: those clients agreed to, else the open and declined offers. None
 * without any.
 */
export function rangeOf(jobs: EarlierJob[], hours: number): PriceRange | null {
  const normal = jobs.filter((job) => !job.special);
  const usable = normal.length ? normal : jobs;
  const accepted = usable.filter((job) => job.outcome === 'accepted');
  const from = accepted.length ? accepted : usable;
  if (!from.length) return null;
  const prices = from.map((job) => scaled(job, hours)).sort((a, b) => a - b);
  // With many of them, the odd very cheap or expensive one doesn't count
  const edge = prices.length >= 5 ? 0.1 : 0;
  return {
    lowest: at(prices, edge),
    middle: at(prices, 0.5),
    highest: at(prices, 1 - edge) * (accepted.length ? STRETCH : 1),
    jobs: from.length,
  };
}

type Rate = {
  perJob: number | null;
  maxHours: number | null;
  perHour: number | null;
};

/**
 * The rate for a kind of job: the category's own as soon as one of its two
 * amounts is filled in, else the general one ('other' has none of its own).
 */
export function rateFor<T extends string, C extends string>(
  rates: Record<T, Rate> & { categories: Record<C, Record<T, Rate>> },
  category: NoInfer<C> | 'other',
  type: T,
): Rate {
  if (category === 'other') return rates[type];
  const own = rates.categories[category][type];
  return own.perJob === null && own.perHour === null ? rates[type] : own;
}

/**
 * The price by the standard rates: the amount per job plus the hours, those
 * above `maxHours` when the amount per job covers the first ones. None
 * when neither is set, or only the hours count and there are none.
 */
export function ratePrice(
  rate: Rate | undefined,
  hours: number,
): number | null {
  const covered = rate?.perJob ? (rate.maxHours ?? 0) : 0;
  const total =
    (rate?.perJob ?? 0) + (rate?.perHour ?? 0) * Math.max(0, hours - covered);
  return total > 0 ? total : null;
}

const within = (value: number, range: PriceRange) =>
  Math.min(range.highest, Math.max(range.lowest, value));

const toFive = (value: number) => Math.round(value / 5) * 5;

/**
 * The price to fill in, with the day's percentage: what the AI chose, kept
 * within the range of earlier jobs (their middle without a choice), and at
 * least what the one doing it costs.
 */
export function historyPrice(
  range: PriceRange,
  chosen: number | null,
  percentage: number,
  cost: number,
): number {
  const base = within(chosen ?? range.middle, range);
  return Math.max(toFive((base * percentage) / 100), Math.ceil(cost / 5) * 5);
}

export const standardPrice = (base: number, percentage: number): number =>
  Math.round(base * percentage) / 100;
