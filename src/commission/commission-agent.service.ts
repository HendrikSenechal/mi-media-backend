import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNotNull, ne } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import {
  assignment,
  assignmentPeriod,
  assignmentStep,
  commission,
  type AgentReport,
  type AssignmentType,
  type CommissionFilled,
  type CommissionStatus,
  type PriceBasis,
  type WorkCategory,
} from '../drizzle/schema';
import { AiService } from '../ai/ai.service';
import { CalendarService } from '../calendar/calendar.service';
import { ASSIGNMENT_TYPES } from './commission.dto';
import {
  CommissionExtractService,
  parse,
  record,
  str,
} from './commission-extract.service';
import { type ExtractedJobDto } from './commission-extract.dto';
import {
  type EarlierJob,
  type PriceRange,
  dayPercentage,
  historyPrice,
  hoursOf,
  rangeOf,
  rateFor,
  ratePrice,
  scaled,
  standardPrice,
} from './commission.pricing';
import { withPlace } from './commission.reading';
import { periodsKey } from './commission.filled';
import { localNow, toDb } from './commission.rules';
import { CommissionService } from './commission.service';

// Requests that are still to be worked out (after a restart, or when the AI
// was too busy) are tried again this often, for this long
const RETRY_EVERY_MS = 2 * 60 * 1000;
const FIRST_LOOK_MS = 15 * 1000;
const GIVE_UP_MS = 60 * 60 * 1000;
// The earlier jobs a price is weighed against, and how many the AI sees
const EARLIER = 60;
const SHOWN = 15;
const MAX_UPSELL = 2;

const ACCEPTED: CommissionStatus[] = [
  'confirmed',
  'delivered',
  'invoiced',
  'paid',
  'done',
];
const PRICED: CommissionStatus[] = [...ACCEPTED, 'offer', 'declined'];

const PRICE_SYSTEM = `You set prices for a photo and video business (Mi Media, Flanders). You get the jobs a client asks for, each with earlier jobs of the same kind: their hours, what they would cost for the hours asked now, and whether the client agreed.

Answer with ONE JSON object and nothing else (no code fence, no explanation):
{
  "prices": [{ "job": number, "amount": number, "reason": string }],
  "upsell": [{ "type": "photo" | "video" | "clips", "title": string, "reason": string }]
}

Prices, one for every job that has a range:
- The highest price this client is likely to accept. Look at what was accepted and declined, how large and demanding the job is, whether it is a returning client, and the budget when one was given.
- Within the job's range, in euro, without VAT, and without the holiday surcharge: that is added afterwards ("holidayPercentage", 100 is none).
- A budget is for all jobs together with that surcharge: stay within it when the ranges allow.
- "reason": one short sentence in Dutch for the owner, on why this price.

Upsell, at most ${MAX_UPSELL}, only kinds of work listed as possible extras:
- Only what really adds something for this client and occasion, e.g. an aftermovie ("video": long-form) for a wedding, short-form videos for social media ("clips") for a business that is active online. Nothing fitting: an empty list.
- "title": a short name in Dutch. "reason": one short sentence in Dutch that can be told to the client. No prices.`;

interface PricedJob extends ExtractedJobDto {
  basis: PriceBasis | null;
}

/** What earlier jobs, the rates and the calendar say about one job. */
interface Ground {
  hours: number;
  earlier: EarlierJob[];
  range: PriceRange | null;
  standard: number | null;
  percentage: number;
  holidays: PriceBasis['holidays'];
}

/**
 * The agent: works out a commission that came in through the website. The AI
 * reads what is asked for and weighs the price against earlier jobs; the
 * standard rates count when there are none, and the calendar adds the
 * holidays. Who to suggest for it isn't the AI's: see recommend. Until it's
 * done (or when it can't be) the commission is what the form filled in, and
 * once someone changes it, the agent leaves it alone.
 */
@Injectable()
export class CommissionAgentService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(CommissionAgentService.name);
  private timers: NodeJS.Timeout[] = [];
  // One at a time: the free AI models allow little at once
  private queue: Promise<void> = Promise.resolve();
  private readonly waiting = new Set<number>();

  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly ai: AiService,
    private readonly reader: CommissionExtractService,
    private readonly calendar: CalendarService,
    private readonly commissions: CommissionService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    this.timers.push(setTimeout(() => void this.look(), FIRST_LOOK_MS));
    this.timers.push(setInterval(() => void this.look(), RETRY_EVERY_MS));
  }

  onModuleDestroy() {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers = [];
  }

  /** Has the agent work out this commission, in the background. */
  start(id: number): void {
    if (this.waiting.has(id)) return;
    this.waiting.add(id);
    this.queue = this.queue
      .then(() => this.run(id))
      .catch((error) =>
        this.logger.error(`Commission ${id} went wrong: ${String(error)}`),
      )
      .finally(() => this.waiting.delete(id));
  }

  // Those still waiting; the ones waiting too long stay as they came in
  private async look() {
    try {
      const rows = await this.db
        .select({ id: commission.id, createdAt: commission.createdAt })
        .from(commission)
        .where(eq(commission.agentStatus, 'pending'))
        .orderBy(asc(commission.id));
      for (const { id, createdAt } of rows) {
        const since = Date.parse(`${createdAt.replace(' ', 'T')}Z`);
        if (Date.now() - since < GIVE_UP_MS) this.start(id);
        else await this.giveUp(id);
      }
    } catch (error) {
      this.logger.error(`Looking for requests failed: ${String(error)}`);
    }
  }

  private async giveUp(id: number) {
    await this.db
      .update(commission)
      .set({ agentStatus: 'failed' })
      .where(and(eq(commission.id, id), eq(commission.agentStatus, 'pending')));
  }

  private async run(id: number) {
    const [found] = await this.db
      .select()
      .from(commission)
      .where(eq(commission.id, id));
    if (found?.agentStatus !== 'pending') return;
    if (found.requestId === null) return this.giveUp(id);

    let read: Awaited<ReturnType<CommissionExtractService['readRequest']>>;
    try {
      read = await this.reader.readRequest(found.requestId);
    } catch (error) {
      // Tried again at the next look
      this.logger.warn(`Request of ${id} not read yet: ${String(error)}`);
      return;
    }
    const category = read.category === 'other' ? found.category : read.category;
    const priced = await this.price({
      commissionId: id,
      clientId: found.clientId,
      category,
      jobs: read.jobs,
      budget: read.budget,
      scope: read.scope,
    });

    // A place that isn't saved yet stays readable in the description
    const description =
      found.locationId || read.location || !read.jobs.length
        ? read.description
        : withPlace(read.description, {
            name: read.locationInfo.name ?? null,
            address: read.locationInfo.address ?? read.asked,
          });
    await this.save(id, {
      // A question keeps saying who it's from
      title: read.jobs.length ? read.title : null,
      description,
      category,
      locationId: found.locationId ?? read.location?.id ?? null,
      jobs: priced.jobs,
      report: { notes: read.notes, upsell: priced.upsell },
      filled: {
        title: read.jobs.length ? read.title : null,
        description,
        category: category === found.category ? null : category,
        location: found.locationId ? null : (read.location?.id ?? null),
      },
    });
  }

  /** Every job with its price, and what else is worth offering. */
  private async price(input: {
    commissionId: number;
    clientId: number;
    category: WorkCategory;
    jobs: ExtractedJobDto[];
    budget: number | null;
    scope: string | null;
  }): Promise<{ jobs: PricedJob[]; upsell: AgentReport['upsell'] }> {
    const { jobs } = input;
    if (!jobs.length) return { jobs: [], upsell: [] };
    const rates = await this.commissions.standardRates();
    const ground = async (type: AssignmentType, periods: Period[]) => {
      const hours = hoursOf(periods);
      const earlier = await this.earlierJobs(type, input);
      return {
        hours,
        earlier,
        range: rangeOf(earlier, hours),
        standard: ratePrice(rateFor(rates, input.category, type), hours),
        ...dayPercentage(periods, await this.daysOf(periods)),
      };
    };
    const grounds = await Promise.all(
      jobs.map((job) => ground(job.type, job.periods)),
    );
    // What the one suggested for it costs: a price never goes below it
    const costs = await this.commissions.suggestedCosts(
      jobs.map((job, id) => ({ id, type: job.type, periods: job.periods })),
    );
    const extras = ASSIGNMENT_TYPES.filter(
      (type) => !jobs.some((job) => job.type === type),
    );
    const choice = await this.choose(input, grounds, extras);

    const priced = jobs.map((job, i) => {
      const { reason, amount } = choice.prices.get(i) ?? {
        reason: null,
        amount: null,
      };
      return { ...job, ...priceOf(grounds[i], amount, reason, costs.get(i)) };
    });
    const upsell: AgentReport['upsell'] = [];
    for (const extra of choice.upsell) {
      const { amount } = priceOf(
        await ground(extra.type, jobs[0].periods),
        null,
        null,
      );
      upsell.push({ ...extra, amount });
    }
    return { jobs: priced, upsell };
  }

  // What the AI chooses. Without an answer the middle of the earlier prices
  // counts, and nothing extra is offered
  private async choose(
    input: {
      category: WorkCategory;
      jobs: ExtractedJobDto[];
      budget: number | null;
      scope: string | null;
    },
    grounds: Ground[],
    extras: AssignmentType[],
  ) {
    const prices = new Map<number, { amount: number; reason: string | null }>();
    const upsell: { type: AssignmentType; title: string; reason: string }[] =
      [];
    try {
      const answer = parse(
        await this.ai.readText(
          PRICE_SYSTEM,
          JSON.stringify({
            occasion: input.category,
            scope: input.scope,
            budget: input.budget,
            possibleExtras: extras,
            jobs: input.jobs.map((job, i) => ({
              job: i,
              type: job.type,
              hours: grounds[i].hours || null,
              days: job.periods.length,
              holidayPercentage: grounds[i].percentage,
              range: grounds[i].range && {
                from: Math.round(grounds[i].range.lowest),
                to: Math.round(grounds[i].range.highest),
              },
              earlier: grounds[i].earlier.slice(0, SHOWN).map((one) => ({
                hours: one.hours || null,
                forTheseHours: Math.round(scaled(one, grounds[i].hours)),
                outcome: one.outcome,
                sameClient: one.sameClient,
              })),
            })),
          }),
        ),
      );
      for (const one of list(answer?.prices)) {
        const amount = Number(one.amount);
        if (Number.isFinite(amount) && amount > 0) {
          prices.set(Number(one.job), {
            amount,
            reason: str(one.reason)?.slice(0, 300) ?? null,
          });
        }
      }
      for (const one of list(answer?.upsell)) {
        const type = extras.find((extra) => extra === one.type);
        const title = str(one.title)?.slice(0, 255);
        const reason = str(one.reason)?.slice(0, 300);
        if (!type || !title || !reason) continue;
        if (upsell.length >= MAX_UPSELL) break;
        if (upsell.some((other) => other.type === type)) continue;
        upsell.push({ type, title, reason });
      }
    } catch (error) {
      this.logger.warn(`No price advice: ${String(error)}`);
    }
    return { prices, upsell };
  }

  // The latest priced jobs of the same kind for the same sort of occasion.
  // Nothing about whose they were leaves this service
  private async earlierJobs(
    type: AssignmentType,
    of: { commissionId: number; clientId: number; category: WorkCategory },
  ): Promise<EarlierJob[]> {
    const rows = await this.db
      .select({
        id: assignment.id,
        amount: assignment.amount,
        status: commission.status,
        clientId: commission.clientId,
      })
      .from(assignment)
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .where(
        and(
          eq(assignment.type, type),
          eq(commission.category, of.category),
          ne(commission.id, of.commissionId),
          inArray(commission.status, PRICED),
          ne(assignment.status, 'cancelled'),
          isNotNull(assignment.amount),
          gt(assignment.amount, 0),
        ),
      )
      .orderBy(desc(assignment.id))
      .limit(EARLIER);
    if (!rows.length) return [];
    const periods = (
      await this.db
        .select()
        .from(assignmentPeriod)
        .where(
          inArray(
            assignmentPeriod.assignmentId,
            rows.map((row) => row.id),
          ),
        )
    ).map((p) => ({
      assignmentId: p.assignmentId,
      startAt: p.startAt.replace(' ', 'T'),
      endAt: p.endAt.replace(' ', 'T'),
    }));
    const days = await this.daysOf(periods);
    return rows.map((row) => {
      const own = periods.filter((p) => p.assignmentId === row.id);
      return {
        amount: Number(row.amount),
        hours: hoursOf(own),
        outcome: ACCEPTED.includes(row.status)
          ? 'accepted'
          : row.status === 'declined'
            ? 'declined'
            : 'open',
        sameClient: row.clientId === of.clientId,
        special: dayPercentage(own, days).percentage !== 100,
      };
    });
  }

  // The calendar's days these periods can touch
  private async daysOf(periods: Period[]) {
    if (!periods.length) return [];
    const starts = periods.map((p) => p.startAt.slice(0, 10)).sort();
    const ends = periods.map((p) => p.endAt.slice(0, 10)).sort();
    return this.calendar.between(starts[0], ends.at(-1)!);
  }

  // Fills in the commission, unless someone changed it in the meantime
  private async save(
    id: number,
    values: {
      title: string | null;
      // None: the message itself stays
      description: string | null;
      category: WorkCategory;
      locationId: number | null;
      jobs: PricedJob[];
      report: AgentReport;
      filled: CommissionFilled;
    },
  ) {
    await this.db.transaction(async (tx) => {
      const [now] = await tx
        .select({ agentStatus: commission.agentStatus })
        .from(commission)
        .where(eq(commission.id, id))
        .for('update');
      if (now?.agentStatus !== 'pending') return;
      await tx
        .update(commission)
        .set({
          ...(values.title && { title: values.title }),
          ...(values.description && { description: values.description }),
          category: values.category,
          locationId: values.locationId,
          agentStatus: 'done',
          agentReport: values.report,
          agentFilled: values.filled,
        })
        .where(eq(commission.id, id));

      // The job the form made becomes the first one, the others are added
      const asked = periodsKey(
        await tx
          .select({
            startAt: assignmentPeriod.startAt,
            endAt: assignmentPeriod.endAt,
          })
          .from(assignmentPeriod)
          .innerJoin(
            assignment,
            eq(assignment.id, assignmentPeriod.assignmentId),
          )
          .where(eq(assignment.commissionId, id)),
      ).replaceAll('T', ' ');
      const made = await tx
        .select({ id: assignment.id })
        .from(assignment)
        .where(eq(assignment.commissionId, id))
        .orderBy(asc(assignment.id));
      for (const [i, job] of values.jobs.entries()) {
        const title = (job.title ?? DEFAULT_TITLES[job.type]).slice(0, 255);
        const periods = periodsKey(job.periods);
        const fields = {
          type: job.type,
          title,
          description: job.description,
          amount: job.amount,
          priceBasis: job.basis,
          agentFilled: {
            title,
            description: job.description,
            // The days the client gave in the form aren't the agent's
            periods: periods.replaceAll('T', ' ') === asked ? null : periods,
          },
        };
        let jobId = made[i]?.id;
        if (jobId) {
          await tx
            .update(assignment)
            .set(fields)
            .where(eq(assignment.id, jobId));
          await tx
            .delete(assignmentPeriod)
            .where(eq(assignmentPeriod.assignmentId, jobId));
        } else {
          [{ id: jobId }] = await tx
            .insert(assignment)
            .values({ commissionId: id, ...fields })
            .$returningId();
          await tx.insert(assignmentStep).values({
            assignmentId: jobId,
            step: 'planned',
            reachedAt: localNow(),
          });
        }
        if (job.periods.length) {
          await tx.insert(assignmentPeriod).values(
            job.periods.map((period, index) => ({
              assignmentId: jobId,
              startAt: toDb(period.startAt),
              endAt: toDb(period.endAt),
              position: index + 1,
            })),
          );
        }
      }
    });
  }
}

type Period = { startAt: string; endAt: string };

const DEFAULT_TITLES: Record<AssignmentType, string> = {
  photo: 'Foto’s',
  video: 'Aftermovie',
  clips: 'Short-form',
};

const list = (value: unknown) =>
  Array.isArray(value) ? value.map((one) => record(one)) : [];

// A job's price and where it comes from: earlier jobs, else the standard
// rates, else none yet
function priceOf(
  ground: Ground,
  chosen: number | null,
  reason: string | null,
  cost = 0,
): { amount: number | null; basis: PriceBasis | null } {
  const { range, standard, percentage, holidays } = ground;
  const basis = { percentage, holidays };
  if (range) {
    return {
      amount: historyPrice(range, chosen, percentage, cost),
      basis: { source: 'history', jobs: range.jobs, reason, ...basis },
    };
  }
  if (standard !== null) {
    return {
      amount: standardPrice(standard, percentage),
      basis: { source: 'rates', jobs: 0, reason: null, ...basis },
    };
  }
  return { amount: null, basis: null };
}
