import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { and, eq, isNotNull, max } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import {
  assignment,
  assignmentPeriod,
  assignmentStep,
  commission,
} from '../drizzle/schema';

// How often finished shoots are looked for, and the first look after a start
const CHECK_EVERY_MS = 5 * 60 * 1000;
const FIRST_CHECK_MS = 10 * 1000;

// Now in Belgian time, as the periods are stored ("2027-06-12 14:00:00")
const localNow = () =>
  new Date()
    .toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' })
    .slice(0, 19);

/**
 * A shoot is shot once it's over: a planned job of a confirmed commission,
 * with someone on it, goes to "shot" (Opgenomen) when the end of its last
 * day or period has passed. Its step is dated at that end, set by nobody.
 */
@Injectable()
export class ShotOnTimeService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ShotOnTimeService.name);
  private timers: NodeJS.Timeout[] = [];

  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    this.timers.push(setTimeout(() => void this.run(), FIRST_CHECK_MS));
    this.timers.push(setInterval(() => void this.run(), CHECK_EVERY_MS));
  }

  onModuleDestroy() {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers = [];
  }

  // One look; whatever goes wrong is only logged, and the next look tries again
  private async run() {
    try {
      const count = await this.markShot();
      if (count) this.logger.log(`${count} shoot(s) moved to shot`);
    } catch (error) {
      this.logger.error(`Moving finished shoots failed: ${String(error)}`);
    }
  }

  /** Moves every finished planned shoot to "shot"; returns how many. */
  async markShot(now = localNow()): Promise<number> {
    const rows = await this.db
      .select({ id: assignment.id, lastEnd: max(assignmentPeriod.endAt) })
      .from(assignment)
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .innerJoin(
        assignmentPeriod,
        eq(assignmentPeriod.assignmentId, assignment.id),
      )
      .where(
        and(
          eq(assignment.status, 'planned'),
          eq(commission.status, 'confirmed'),
          isNotNull(assignment.employeeId),
        ),
      )
      .groupBy(assignment.id);

    const over = rows.filter(
      (row) => row.lastEnd !== null && String(row.lastEnd) <= now,
    );
    let moved = 0;
    for (const row of over) {
      await this.db.transaction(async (tx) => {
        // Only when it's still planned (nobody moved it in the meantime)
        const [result] = await tx
          .update(assignment)
          .set({ status: 'shot' })
          .where(
            and(eq(assignment.id, row.id), eq(assignment.status, 'planned')),
          );
        if (!result.affectedRows) return;
        await tx.insert(assignmentStep).values({
          assignmentId: row.id,
          step: 'shot',
          reachedAt: String(row.lastEnd).slice(0, 19),
          setBy: null,
        });
        moved += 1;
      });
    }
    return moved;
  }
}
