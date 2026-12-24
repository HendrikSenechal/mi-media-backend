// Who to ask for a job, by plain rules: the highest in rank for that kind of
// work who is free then. No AI and no database, so it can be tested alone.
import { type AssignmentType } from '../drizzle/schema';

interface Period {
  startAt: string;
  endAt: string;
}

export interface OpenJob {
  id: number;
  type: AssignmentType;
  periods: Period[];
  // Who said they can't
  declinedBy: number | null;
}

export interface Suggestion {
  userId: number;
  // The higher ranked ones who can't, and why
  passed: { userId: number; reason: 'busy' | 'declined' }[];
}

const overlap = (a: Period[], b: Period[]) =>
  a.some((x) => b.some((y) => x.startAt < y.endAt && x.endAt > y.startAt));

/**
 * Someone for each open job: `ranks` has who does each kind of work, first in
 * rank first, and `busy` what they're already on. One person isn't suggested
 * for two jobs at the same time, so the job the fewest can do goes first.
 */
export function recommend(
  jobs: OpenJob[],
  ranks: Record<AssignmentType, number[]>,
  busy: Map<number, Period[]>,
): Map<number, Suggestion> {
  const taken = new Map([...busy].map(([id, periods]) => [id, [...periods]]));
  const free = (userId: number, job: OpenJob) =>
    !overlap(job.periods, taken.get(userId) ?? []);
  const able = (job: OpenJob) =>
    ranks[job.type].filter((id) => id !== job.declinedBy && free(id, job));

  const found = new Map<number, Suggestion>();
  const left = [...jobs];
  while (left.length) {
    left.sort((a, b) => able(a).length - able(b).length || a.id - b.id);
    const job = left.shift()!;
    const [userId] = able(job);
    if (userId === undefined) continue;
    const rank = ranks[job.type];
    found.set(job.id, {
      userId,
      passed: rank.slice(0, rank.indexOf(userId)).map((id) => ({
        userId: id,
        reason: id === job.declinedBy ? 'declined' : 'busy',
      })),
    });
    taken.set(userId, [...(taken.get(userId) ?? []), ...job.periods]);
  }
  return found;
}
