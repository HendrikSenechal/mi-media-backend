import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  like,
  max,
  min,
  or,
  type SQL,
} from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import {
  assignment,
  assignmentPeriod,
  client,
  commission,
  location,
  request,
  user,
  type AssignmentType,
  type CommissionStatus,
} from '../drizzle/schema';
import { Role } from '../common/enums';
import { text } from '../client/client.format';
import { toLocationResponse } from '../location/location.service';
import {
  AssignmentInputDto,
  AssignmentResponseDto,
  CommissionResponseDto,
  CommissionSummaryDto,
  CreateCommissionDto,
  EmployeeOptionDto,
  PeriodInputDto,
  UpdateAssignmentDto,
  UpdateCommissionDto,
} from './commission.dto';

// Roles that can do an assignment (clients can't)
const EMPLOYEE_ROLES = [
  Role.ADMINISTRATOR,
  Role.MANAGER,
  Role.EDITOR,
  Role.EMPLOYEE,
];

// "2027-06-12T14:00" <-> "2027-06-12 14:00:00" (DATETIME, local time)
const toDb = (value: string) => `${value.replace('T', ' ')}:00`;
const fromDb = (value: string) => value.slice(0, 16).replace(' ', 'T');
const date = (value: string | null | undefined) =>
  value ? `${value} 00:00:00` : null;

type Tx = Parameters<Parameters<DatabaseProvider['transaction']>[0]>[0];

export interface CommissionFilter {
  search?: string;
  status?: CommissionStatus;
  clientId?: number;
  all?: boolean;
}

/**
 * Commissions (a client's job) with their assignments: what (photos, video
 * or clips), who does it, and on which days or periods.
 */
@Injectable()
export class CommissionService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  async getAll(filter: CommissionFilter = {}): Promise<CommissionSummaryDto[]> {
    const conditions: SQL[] = [];
    if (!filter.all) conditions.push(eq(commission.isActive, 1));
    if (filter.status) conditions.push(eq(commission.status, filter.status));
    if (filter.clientId !== undefined) {
      conditions.push(eq(commission.clientId, filter.clientId));
    }
    const term = filter.search?.trim();
    if (term) {
      const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        or(like(commission.title, pattern), like(client.name, pattern))!,
      );
    }

    const rows = await this.db
      .select({
        commission,
        clientName: client.name,
        firstStart: min(assignmentPeriod.startAt),
        lastEnd: max(assignmentPeriod.endAt),
      })
      .from(commission)
      .innerJoin(client, eq(client.id, commission.clientId))
      .leftJoin(assignment, eq(assignment.commissionId, commission.id))
      .leftJoin(
        assignmentPeriod,
        eq(assignmentPeriod.assignmentId, assignment.id),
      )
      .where(conditions.length ? and(...conditions) : undefined)
      .groupBy(commission.id)
      .orderBy(desc(commission.createdAt), desc(commission.id));

    // Counted apart: the join above has a row per period
    const ids = rows.map((r) => r.commission.id);
    const counts = ids.length
      ? await this.db
          .select({
            commissionId: assignment.commissionId,
            type: assignment.type,
            n: count(),
          })
          .from(assignment)
          .where(inArray(assignment.commissionId, ids))
          .groupBy(assignment.commissionId, assignment.type)
      : [];
    const countOf = (id: number) =>
      counts
        .filter((c) => c.commissionId === id)
        .reduce((sum, c) => sum + Number(c.n), 0);
    const typesOf = (id: number) =>
      sortTypes(counts.filter((c) => c.commissionId === id).map((c) => c.type));

    return rows.map((row) =>
      toSummary(row.commission, row.clientName, {
        assignmentCount: countOf(row.commission.id),
        assignmentTypes: typesOf(row.commission.id),
        firstStart: row.firstStart ? fromDb(String(row.firstStart)) : null,
        lastEnd: row.lastEnd ? fromDb(String(row.lastEnd)) : null,
      }),
    );
  }

  async getById(id: number): Promise<CommissionResponseDto> {
    const [row] = await this.db
      .select({
        commission,
        clientName: client.name,
        creatorName: user.name,
        creatorLastname: user.lastname,
        location,
      })
      .from(commission)
      .innerJoin(client, eq(client.id, commission.clientId))
      .leftJoin(user, eq(user.id, commission.createdBy))
      .leftJoin(location, eq(location.id, commission.locationId))
      .where(eq(commission.id, id));
    if (!row) throw new NotFoundException('No commission with this id exists');

    const assignments = await this.assignmentsOf([id]);
    const periods = assignments.flatMap((a) => a.periods);
    const c = row.commission;

    return {
      ...toSummary(c, row.clientName, {
        assignmentCount: assignments.length,
        assignmentTypes: sortTypes(assignments.map((a) => a.type)),
        firstStart: periods.length
          ? periods.map((p) => p.startAt).sort()[0]
          : null,
        lastEnd: periods.length
          ? periods
              .map((p) => p.endAt)
              .sort()
              .at(-1)!
          : null,
      }),
      description: c.description,
      location: row.location ? toLocationResponse(row.location) : null,
      createdBy:
        c.createdBy !== null && row.creatorName !== null
          ? {
              id: c.createdBy,
              name: `${row.creatorName} ${row.creatorLastname ?? ''}`.trim(),
            }
          : null,
      updatedAt: c.updatedAt,
      assignments,
    };
  }

  /** A new commission with its assignments; from a request, that request converts. */
  async create(
    dto: CreateCommissionDto,
    createdBy: number,
  ): Promise<CommissionResponseDto> {
    await this.assertClient(dto.clientId);
    if (dto.locationId) await this.assertLocations([dto.locationId]);
    const assignments = dto.assignments ?? [];
    for (const input of assignments) await this.assertAssignment(input);
    if (dto.requestId !== undefined)
      await this.assertConvertible(dto.requestId);

    const id = await this.db.transaction(async (tx) => {
      const [{ id }] = await tx
        .insert(commission)
        .values({
          ...commissionValues(dto),
          clientId: dto.clientId,
          title: dto.title.trim(),
          requestId: dto.requestId ?? null,
          createdBy,
        })
        .$returningId();

      for (const input of assignments) await insertAssignment(tx, id, input);

      if (dto.requestId !== undefined) {
        const [req] = await tx
          .select({ clientId: request.clientId })
          .from(request)
          .where(eq(request.id, dto.requestId));
        await tx
          .update(request)
          .set({
            status: 'converted',
            // A request without a client now belongs to this one
            ...(req?.clientId === null && {
              clientId: dto.clientId,
              linkedBy: 'manual' as const,
            }),
          })
          .where(eq(request.id, dto.requestId));
      }
      return id;
    });
    return this.getById(id);
  }

  async update(
    id: number,
    dto: UpdateCommissionDto,
  ): Promise<CommissionResponseDto> {
    await this.getById(id);
    if (dto.clientId !== undefined) await this.assertClient(dto.clientId);
    if (dto.locationId) await this.assertLocations([dto.locationId]);
    const changes = commissionValues(dto);
    if (dto.title !== undefined) changes.title = dto.title.trim();
    if (dto.clientId !== undefined) changes.clientId = dto.clientId;
    if (Object.keys(changes).length) {
      await this.db
        .update(commission)
        .set(changes)
        .where(eq(commission.id, id));
    }
    return this.getById(id);
  }

  /** Deletes a commission and its assignments; its request goes back to handled. */
  async remove(id: number): Promise<void> {
    const found = await this.getById(id);
    await this.db.transaction(async (tx) => {
      if (found.requestId !== null) {
        await tx
          .update(request)
          .set({ status: 'handled' })
          .where(eq(request.id, found.requestId));
      }
      await tx.delete(commission).where(eq(commission.id, id));
    });
  }

  async addAssignment(
    commissionId: number,
    dto: AssignmentInputDto,
  ): Promise<AssignmentResponseDto> {
    await this.getById(commissionId);
    await this.assertAssignment(dto);
    const id = await this.db.transaction((tx) =>
      insertAssignment(tx, commissionId, dto),
    );
    return this.getAssignment(id);
  }

  /** Changes an assignment; with `periods`, they replace the old ones. */
  async updateAssignment(
    id: number,
    dto: UpdateAssignmentDto,
  ): Promise<AssignmentResponseDto> {
    await this.getAssignment(id);
    await this.assertAssignment(dto);
    await this.db.transaction(async (tx) => {
      const changes = assignmentValues(dto);
      if (dto.title !== undefined) changes.title = dto.title.trim();
      if (Object.keys(changes).length) {
        await tx.update(assignment).set(changes).where(eq(assignment.id, id));
      }
      if (dto.periods !== undefined) {
        await tx
          .delete(assignmentPeriod)
          .where(eq(assignmentPeriod.assignmentId, id));
        await insertPeriods(tx, id, dto.periods);
      }
    });
    return this.getAssignment(id);
  }

  async removeAssignment(id: number): Promise<void> {
    await this.getAssignment(id);
    await this.db.delete(assignment).where(eq(assignment.id, id));
  }

  /** Who can do an assignment: active accounts except clients. */
  async employeeOptions(): Promise<EmployeeOptionDto[]> {
    return this.db
      .select({
        id: user.id,
        name: user.name,
        lastname: user.lastname,
        role: user.role,
      })
      .from(user)
      .where(and(eq(user.active, 1), inArray(user.role, EMPLOYEE_ROLES)))
      .orderBy(asc(user.name), asc(user.lastname));
  }

  private async getAssignment(id: number): Promise<AssignmentResponseDto> {
    const [row] = await this.db
      .select({ commissionId: assignment.commissionId })
      .from(assignment)
      .where(eq(assignment.id, id));
    if (!row) throw new NotFoundException('No assignment with this id exists');
    const all = await this.assignmentsOf([row.commissionId]);
    return all.find((a) => a.id === id)!;
  }

  // Assignments with their location, employee and periods (by time)
  private async assignmentsOf(
    commissionIds: number[],
  ): Promise<AssignmentResponseDto[]> {
    const rows = await this.db
      .select({
        assignment,
        location,
        employeeName: user.name,
        employeeLastname: user.lastname,
      })
      .from(assignment)
      .leftJoin(location, eq(location.id, assignment.locationId))
      .leftJoin(user, eq(user.id, assignment.employeeId))
      .where(inArray(assignment.commissionId, commissionIds))
      .orderBy(asc(assignment.id));
    if (!rows.length) return [];

    const periods = await this.db
      .select({ period: assignmentPeriod, location })
      .from(assignmentPeriod)
      .leftJoin(location, eq(location.id, assignmentPeriod.locationId))
      .where(
        inArray(
          assignmentPeriod.assignmentId,
          rows.map((r) => r.assignment.id),
        ),
      )
      .orderBy(asc(assignmentPeriod.startAt), asc(assignmentPeriod.position));

    const assignments = rows.map(
      ({ assignment: a, location: loc, ...row }) => ({
        id: a.id,
        commissionId: a.commissionId,
        type: a.type,
        title: a.title,
        description: a.description,
        status: a.status,
        location: loc ? toLocationResponse(loc) : null,
        employee:
          a.employeeId !== null && row.employeeName !== null
            ? {
                id: a.employeeId,
                name: row.employeeName,
                lastname: row.employeeLastname ?? '',
              }
            : null,
        amount: a.amount === null ? null : Number(a.amount),
        isActive: Boolean(a.isActive),
        periods: periods
          .filter((p) => p.period.assignmentId === a.id)
          .map(({ period: p, location: ploc }) => ({
            id: p.id,
            startAt: fromDb(p.startAt),
            endAt: fromDb(p.endAt),
            label: p.label,
            location: ploc ? toLocationResponse(ploc) : null,
          })),
      }),
    );
    // Assignments in the order of their first day
    return assignments.sort((x, y) =>
      (x.periods[0]?.startAt ?? '').localeCompare(y.periods[0]?.startAt ?? ''),
    );
  }

  private async assertClient(id: number) {
    const [found] = await this.db
      .select({ id: client.id })
      .from(client)
      .where(eq(client.id, id));
    if (!found) throw new BadRequestException('No client with this id exists');
  }

  private async assertLocations(ids: number[]) {
    const found = await this.db
      .select({ id: location.id })
      .from(location)
      .where(inArray(location.id, ids));
    if (found.length !== ids.length) {
      throw new BadRequestException('Unknown location');
    }
  }

  private async assertConvertible(requestId: number) {
    const [found] = await this.db
      .select({ id: request.id })
      .from(request)
      .where(eq(request.id, requestId));
    if (!found) throw new BadRequestException('No request with this id exists');
    const [taken] = await this.db
      .select({ id: commission.id })
      .from(commission)
      .where(eq(commission.requestId, requestId));
    if (taken)
      throw new ConflictException('This request was already converted');
  }

  // Periods end after they start; the locations and the employee exist
  private async assertAssignment(input: UpdateAssignmentDto) {
    const locationIds = new Set<number>();
    if (input.locationId) locationIds.add(input.locationId);
    for (const period of input.periods ?? []) {
      if (period.endAt <= period.startAt) {
        throw new BadRequestException('A period must end after it starts');
      }
      if (period.locationId) locationIds.add(period.locationId);
    }
    if (locationIds.size) await this.assertLocations([...locationIds]);
    if (input.employeeId) {
      const [found] = await this.db
        .select({ id: user.id })
        .from(user)
        .where(
          and(
            eq(user.id, input.employeeId),
            inArray(user.role, EMPLOYEE_ROLES),
          ),
        );
      if (!found) throw new BadRequestException('Unknown employee');
    }
  }
}

async function insertAssignment(
  tx: Tx,
  commissionId: number,
  input: AssignmentInputDto,
): Promise<number> {
  const [{ id }] = await tx
    .insert(assignment)
    .values({
      ...assignmentValues(input),
      commissionId,
      title: input.title?.trim() ?? '',
    })
    .$returningId();
  await insertPeriods(tx, id, input.periods);
  return id;
}

async function insertPeriods(
  tx: Tx,
  assignmentId: number,
  periods: PeriodInputDto[],
) {
  await tx.insert(assignmentPeriod).values(
    periods.map((period, index) => ({
      assignmentId,
      startAt: toDb(period.startAt),
      endAt: toDb(period.endAt),
      label: text(period.label),
      locationId: period.locationId ?? null,
      position: index + 1,
    })),
  );
}

function commissionValues(
  dto: UpdateCommissionDto,
): Partial<typeof commission.$inferInsert> {
  const changes: Partial<typeof commission.$inferInsert> = {};
  if (dto.description !== undefined)
    changes.description = text(dto.description);
  if (dto.category !== undefined) changes.category = dto.category;
  if (dto.status !== undefined) changes.status = dto.status;
  if (dto.locationId !== undefined) changes.locationId = dto.locationId;
  if (dto.quoteAmount !== undefined) changes.quoteAmount = dto.quoteAmount;
  if (dto.invoicedAt !== undefined) changes.invoicedAt = date(dto.invoicedAt);
  if (dto.isActive !== undefined) changes.isActive = dto.isActive ? 1 : 0;
  return changes;
}

function assignmentValues(
  dto: UpdateAssignmentDto,
): Partial<typeof assignment.$inferInsert> {
  const changes: Partial<typeof assignment.$inferInsert> = {};
  if (dto.type !== undefined) changes.type = dto.type;
  if (dto.description !== undefined)
    changes.description = text(dto.description);
  if (dto.status !== undefined) changes.status = dto.status;
  if (dto.locationId !== undefined) changes.locationId = dto.locationId;
  if (dto.employeeId !== undefined) changes.employeeId = dto.employeeId;
  if (dto.amount !== undefined) changes.amount = dto.amount;
  if (dto.isActive !== undefined) changes.isActive = dto.isActive ? 1 : 0;
  return changes;
}

const TYPE_ORDER: AssignmentType[] = ['photo', 'video', 'clips'];

/** Each kind once, photo before video before clips. */
const sortTypes = (types: AssignmentType[]) =>
  TYPE_ORDER.filter((type) => types.includes(type));

// A plain object with the summary's fields (it gets spread into the detail)
type Summary = { [K in keyof CommissionSummaryDto]: CommissionSummaryDto[K] };

function toSummary(
  c: typeof commission.$inferSelect,
  clientName: string,
  extra: Pick<
    Summary,
    'assignmentCount' | 'assignmentTypes' | 'firstStart' | 'lastEnd'
  >,
): Summary {
  return {
    id: c.id,
    title: c.title,
    category: c.category,
    status: c.status,
    client: { id: c.clientId, name: clientName },
    requestId: c.requestId,
    quoteAmount: c.quoteAmount === null ? null : Number(c.quoteAmount),
    invoicedAt: c.invoicedAt ? c.invoicedAt.slice(0, 10) : null,
    isActive: Boolean(c.isActive),
    createdAt: c.createdAt,
    ...extra,
  };
}
