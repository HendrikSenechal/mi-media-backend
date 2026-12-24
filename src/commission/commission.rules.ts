// The plain rules behind fees, deliveries and requested days: no database,
// so they can be tested on their own. Times are local (Belgian) as planned,
// "2027-06-12T14:00"; days are "2027-06-12".
import { type AssignmentStatus } from '../drizzle/schema';

/** "2027-06-12T14:00" as the database takes it. */
export const toDb = (value: string) => `${value.replace('T', ' ')}:00`;

/** Now, in local time, as the database takes it. */
export const localNow = () =>
  new Date()
    .toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' })
    .slice(0, 19);

/** Days from one day to another: 2027-07-08 -> 2027-07-10 is 2, the other way -2. */
export function daysBetween(from: string, to: string): number {
  const day = (value: string) => Date.parse(`${value}T00:00:00Z`);
  return Math.round((day(to) - day(from)) / 86_400_000);
}

/** The day `days` after (or before) this one. */
export function addDays(day: string, days: number): string {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/**
 * The day a job is to be delivered: `term` days after its last day (one
 * ending at midnight ended the day before).
 */
export function deliveryDay(lastEnd: string, term: number): string {
  const day = lastEnd.slice(0, 10);
  return addDays(day, lastEnd.slice(11, 16) === '00:00' ? term - 1 : term);
}

// Sums of money, rounded to cents (fees are stored with two decimals)
const cents = (value: number) => Math.round(value * 100) / 100;

/** What a job pays by the hour: all its periods at the rate; none without hours. */
export function hourlyFee(
  rate: number,
  periods: { startAt: string; endAt: string }[],
): number | null {
  const time = (value: string) => Date.parse(`${value.slice(0, 16)}Z`);
  const ms = periods.reduce(
    (sum, p) => sum + Math.max(0, time(p.endAt) - time(p.startAt)),
    0,
  );
  return ms ? cents(cents(ms / 3_600_000) * rate) : null;
}

export interface OwedJob {
  assignmentId: number;
  assignmentTitle: string;
  commissionId: number;
  commissionTitle: string;
  status: AssignmentStatus;
  fee: number;
  travelFee: number;
  // When its last day ends ("2027-06-12T23:30"), none without days
  lastEnd: string | null;
  employee: { id: number; name: string; lastname: string };
}

/**
 * The unpaid fees per person. A fee is due once the work is done: its last
 * day is over, or it's delivered. People with the most due come first, their
 * jobs soonest first.
 */
export function owedPerPerson(jobs: OwedJob[], now: string) {
  const people = new Map<
    number,
    {
      employee: OwedJob['employee'];
      open: number;
      due: number;
      jobs: (Omit<OwedJob, 'employee'> & { due: boolean })[];
    }
  >();
  for (const { employee, ...job } of jobs) {
    const due =
      job.status === 'delivered' ||
      (job.lastEnd !== null && job.lastEnd <= now);
    const person = people.get(employee.id) ?? {
      employee,
      open: 0,
      due: 0,
      jobs: [],
    };
    const owes = job.fee + job.travelFee;
    person.open = cents(person.open + owes);
    if (due) person.due = cents(person.due + owes);
    person.jobs.push({ ...job, due });
    people.set(employee.id, person);
  }
  const items = [...people.values()];
  for (const person of items) {
    // Without days last
    person.jobs.sort((a, b) =>
      (a.lastEnd ?? '9999').localeCompare(b.lastEnd ?? '9999'),
    );
  }
  items.sort(
    (a, b) =>
      b.due - a.due ||
      b.open - a.open ||
      a.employee.name.localeCompare(b.employee.name),
  );
  return {
    items,
    open: cents(items.reduce((sum, p) => sum + p.open, 0)),
    due: cents(items.reduce((sum, p) => sum + p.due, 0)),
  };
}

// "2026-10-03T14:30": a requested day's start or end as the form keeps it
const LOCAL_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

// A day and time that exist: not the 31st of February
const exists = (value: string) => {
  const time = new Date(`${value}:00Z`);
  return (
    !Number.isNaN(time.getTime()) && time.toISOString().slice(0, 16) === value
  );
};

/** "2027-06-12T14:00" plus `hours`, as a local time again. */
function addHours(value: string, hours: number) {
  const time = new Date(`${value}:00Z`);
  time.setUTCHours(time.getUTCHours() + hours);
  return time.toISOString().slice(0, 16);
}

/**
 * A requested day as a period: four hours when it gave no end, and "23:00 –
 * 03:00" on one date is the next night. None when its start isn't a time.
 */
export function requestedPeriod(day: {
  start?: string;
  end?: string;
}): { startAt: string; endAt: string } | null {
  if (!day?.start || !LOCAL_TIME.test(day.start)) return null;
  const startAt = day.start.slice(0, 16);
  if (!exists(startAt)) return null;
  let endAt =
    day.end && LOCAL_TIME.test(day.end) && exists(day.end.slice(0, 16))
      ? day.end.slice(0, 16)
      : addHours(startAt, 4);
  if (endAt <= startAt) endAt = addHours(endAt, 24);
  return { startAt, endAt };
}
