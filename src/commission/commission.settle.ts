import { sql } from 'drizzle-orm';
import { type DatabaseProvider } from '../drizzle/drizzle.provider';
import { assignment, commission, user } from '../drizzle/schema';

type Tx = Parameters<Parameters<DatabaseProvider['transaction']>[0]>[0];

// Nobody is still owed a fee: the same fees as on
// the list of what's owed (CommissionService.owed)
const settled = sql`(NOT EXISTS (
  SELECT 1 FROM ${assignment}
  INNER JOIN ${user} ON ${user.id} = ${assignment.employeeId}
  WHERE ${assignment.commissionId} = ${commission.id}
    AND ${assignment.status} <> 'cancelled'
    AND ${assignment.feePaidAt} IS NULL
    AND ${user.unpaid} = 0
    AND (${assignment.fee} > 0 OR ${assignment.travelFee} > 0)
))`;

/**
 * A commission the client has paid is done once everyone who worked on it is
 * paid too, and only paid again when that's no longer so. Paid itself is set
 * by hand. Every commission, or only `id`; to call after anything that
 * changes a status or a fee.
 */
export async function settleCommissions(tx: Tx, id?: number): Promise<void> {
  const only = id === undefined ? sql`` : sql` AND ${commission.id} = ${id}`;
  await tx
    .update(commission)
    .set({ status: 'done' })
    .where(sql`${commission.status} = 'paid' AND ${settled}${only}`);
  await tx
    .update(commission)
    .set({ status: 'paid' })
    .where(sql`${commission.status} = 'done' AND NOT ${settled}${only}`);
}
