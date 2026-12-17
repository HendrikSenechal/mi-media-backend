// The plain rules behind fees and deliveries: no database,
// so they can be tested on their own. Times are local (Belgian) as planned,
// "2027-06-12T14:00"; days are "2027-06-12".
import { type AssignmentStatus } from '../drizzle/schema';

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
 * Whether a delivery deadline fits the job: not before its first day (a job
 * can't be delivered before it's shot). Fine without a deadline or days.
 */
export function deliveryFits(
  deliveryDue: string | null | undefined,
  periods: { startAt: string }[],
): boolean {
  if (!deliveryDue || !periods.length) return true;
  const first = periods.map((p) => p.startAt.slice(0, 10)).sort()[0];
  return deliveryDue >= first;
}

// Sums of money, rounded to cents (fees are stored with two decimals)
const cents = (value: number) => Math.round(value * 100) / 100;

export interface OwedJob {
  assignmentId: number;
  assignmentTitle: string;
  commissionId: number;
  commissionTitle: string;
  status: AssignmentStatus;
  fee: number;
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
    person.open = cents(person.open + job.fee);
    if (due) person.due = cents(person.due + job.fee);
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
