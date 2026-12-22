import { sql } from 'drizzle-orm';
import { type DatabaseProvider } from '../drizzle/drizzle.provider';
import { assignment, commission, user } from '../drizzle/schema';

type Tx = Parameters<Parameters<DatabaseProvider['transaction']>[0]>[0];

// The client has paid, and nobody is still owed a fee: the same fees as on
// the list of what's owed (CommissionService.owed)
const settled = sql`(${commission.paidAt} IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM ${assignment}
  INNER JOIN ${user} ON ${user.id} = ${assignment.employeeId}
  WHERE ${assignment.commissionId} = ${commission.id}
    AND ${assignment.status} <> 'cancelled'
    AND ${assignment.feePaidAt} IS NULL
    AND ${user.unpaid} = 0
    AND (${assignment.fee} > 0 OR ${assignment.travelFee} > 0)
))`;

/**
 * A delivered commission is done once the client and everyone who worked on
 * it are paid, and only delivered again when that's no longer so. Delivered
 * itself is set by hand. Every commission, or only `id`; to call after
 * anything that changes a status, a payment or a fee.
 */
export async function settleCommissions(tx: Tx, id?: number): Promise<void> {
  const only = id === undefined ? sql`` : sql` AND ${commission.id} = ${id}`;
  await tx
    .update(commission)
    .set({ status: 'done' })
    .where(sql`${commission.status} = 'delivered' AND ${settled}${only}`);
  await tx
    .update(commission)
    .set({ status: 'delivered' })
    .where(sql`${commission.status} = 'done' AND NOT ${settled}${only}`);
}
