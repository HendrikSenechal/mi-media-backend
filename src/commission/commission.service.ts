import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  like,
  lt,
  ne,
  max,
  min,
  notInArray,
  or,
  sql,
  sum,
  type SQL,
} from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import {
  assignment,
  assignmentPeriod,
  assignmentStep,
  client,
  commission,
  cost,
  location,
  request,
  user,
  type AssignmentResponse,
  type AssignmentStatus,
  type AssignmentType,
  type CommissionStatus,
  type NotificationType,
  type WorkCategory,
} from '../drizzle/schema';
import { NotificationService } from '../notification/notification.service';
import { Role } from '../common/enums';
import { type PageSlice } from '../common/common.dto';
import { text } from '../client/client.format';
import { costFigures } from '../cost/cost.figures';
import { toLocationResponse } from '../location/location.service';
import {
  commissionDay,
  COUNTED_STATUSES,
  costDay,
  dayOfEnd,
  FiscalService,
} from '../fiscal/fiscal.service';
import {
  ASSIGNMENT_STEPS,
  AssignmentInputDto,
  AssignmentResponseDto,
  CalendarItemDto,
  CommissionResponseDto,
  CommissionSummaryDto,
  CreateCommissionDto,
  DashboardResponseDto,
  EmployeeOptionDto,
  MyAssignmentDto,
  PeriodInputDto,
  UpdateAssignmentDto,
  UpdateCommissionDto,
} from './commission.dto';

// Who does something: assigning employees is for administrators and managers
export interface Actor {
  id: number;
  canAssign: boolean;
}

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

// The day after "2027-06-30": "2027-07-01"
const addDay = (day: string) => {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

// Now in Belgian time, as the periods are stored ("2027-06-12 14:00:00")
const localNow = () =>
  new Date()
    .toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' })
    .slice(0, 19);

// "Veldstraat 12, 9000 Gent" (plus the country when it isn't Belgium)
const address = (place: {
  street: string | null;
  houseNumber: string | null;
  postalCode: string | null;
  city: string | null;
  country: string | null;
}) =>
  [
    [place.street, place.houseNumber].filter(Boolean).join(' '),
    [place.postalCode, place.city].filter(Boolean).join(' '),
    place.country && place.country !== 'BE' ? place.country : '',
  ]
    .filter(Boolean)
    .join(', ') || null;

/** A day of a job with everything known about it (the calendar feeds). */
export interface FeedPeriod {
  id: number;
  startAt: string;
  endAt: string;
  // Its place among the job's days: day 2 of 3
  day: number;
  days: number;
  assignment: {
    id: number;
    type: AssignmentType;
    title: string;
    description: string | null;
    status: AssignmentStatus;
    amount: number | null;
    employeeId: number | null;
    employee: string | null;
  };
  commission: {
    id: number;
    title: string;
    description: string | null;
    category: WorkCategory;
    status: CommissionStatus;
  };
  client: {
    name: string;
    contactName: string | null;
    email: string | null;
    telephone: string | null;
    address: string | null;
  };
  location: {
    name: string;
    address: string | null;
    latitude: string | number | null;
    longitude: string | number | null;
    notes: string | null;
  } | null;
}

type Tx = Parameters<Parameters<DatabaseProvider['transaction']>[0]>[0];

export interface CommissionFilter {
  search?: string;
  status?: CommissionStatus;
  clientId?: number;
  // A day (2026-11-03): the commissions that take place nearest to it first
  near?: string;
  // The fiscal year they're booked in; those without days count for this
  // year and later
  year?: number;
  // One page; without it, all of them
  slice?: PageSlice | null;
}

/**
 * Commissions (a client's job) with their assignments: what (photos, video
 * or clips), who does it, and on which days or periods.
 */
@Injectable()
export class CommissionService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly fiscal: FiscalService,
    private readonly notifications: NotificationService,
  ) {}

  async getAll(
    filter: CommissionFilter = {},
  ): Promise<{ items: CommissionSummaryDto[]; total: number }> {
    const conditions: SQL[] = [];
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
    if (filter.year !== undefined) {
      const { year } = filter;
      const inYear = and(
        gte(commissionDay, `${year}-01-01`),
        lt(commissionDay, `${year + 1}-01-01`),
      )!;
      conditions.push(
        year >= Number(localNow().slice(0, 4))
          ? or(inYear, sql`${commissionDay} IS NULL`)!
          : inYear,
      );
    }

    const where = conditions.length ? and(...conditions) : undefined;
    const query = this.db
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
      .where(where)
      .groupBy(commission.id)
      .orderBy(
        ...(filter.near
          ? [
              // Without days last; the rest by how far their first day is
              sql`MIN(${assignmentPeriod.startAt}) IS NULL`,
              sql`ABS(DATEDIFF(MIN(${assignmentPeriod.startAt}), ${filter.near}))`,
            ]
          : []),
        desc(commission.createdAt),
        desc(commission.id),
      )
      .$dynamic();
    if (filter.slice) {
      query.limit(filter.slice.limit).offset(filter.slice.offset);
    }
    const rows = await query;
    const [{ total }] = await this.db
      .select({ total: count() })
      .from(commission)
      .innerJoin(client, eq(client.id, commission.clientId))
      .where(where);

    // Counted apart: the join above has a row per period
    const ids = rows.map((r) => r.commission.id);
    const counts = ids.length
      ? await this.db
          .select({
            commissionId: assignment.commissionId,
            type: assignment.type,
            n: count(),
            total: sum(assignment.amount),
          })
          .from(assignment)
          .where(inArray(assignment.commissionId, ids))
          .groupBy(assignment.commissionId, assignment.type)
      : [];
    const countOf = (id: number) =>
      counts
        .filter((c) => c.commissionId === id)
        .reduce((sum, c) => sum + Number(c.n), 0);
    const totalOf = (id: number) =>
      counts
        .filter((c) => c.commissionId === id)
        .reduce((total, c) => total + Number(c.total ?? 0), 0);
    const typesOf = (id: number) =>
      sortTypes(counts.filter((c) => c.commissionId === id).map((c) => c.type));

    const closed = await this.fiscal.closedTest();
    const items = rows.map((row) =>
      toSummary(row.commission, row.clientName, closed, {
        assignmentCount: countOf(row.commission.id),
        assignmentTypes: typesOf(row.commission.id),
        totalAmount: totalOf(row.commission.id),
        firstStart: row.firstStart ? fromDb(String(row.firstStart)) : null,
        lastEnd: row.lastEnd ? fromDb(String(row.lastEnd)) : null,
      }),
    );
    return { items, total: Number(total) };
  }

  /**
   * The calendar: every assignment's period that overlaps the days `from`
   * to `to` ("2027-06-01", both included), with its commission.
   */
  async calendar(from: string, to: string): Promise<CalendarItemDto[]> {
    const rows = await this.db
      .select({
        id: assignmentPeriod.id,
        startAt: assignmentPeriod.startAt,
        endAt: assignmentPeriod.endAt,
        assignmentType: assignment.type,
        assignmentTitle: assignment.title,
        employeeName: user.name,
        employeeLastname: user.lastname,
        commissionId: commission.id,
        commissionTitle: commission.title,
        category: commission.category,
        status: commission.status,
        clientName: client.name,
      })
      .from(assignmentPeriod)
      .innerJoin(assignment, eq(assignment.id, assignmentPeriod.assignmentId))
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .innerJoin(client, eq(client.id, commission.clientId))
      .leftJoin(user, eq(user.id, assignment.employeeId))
      .where(
        and(
          lt(assignmentPeriod.startAt, `${addDay(to)} 00:00:00`),
          gt(assignmentPeriod.endAt, `${from} 00:00:00`),
        ),
      )
      .orderBy(asc(assignmentPeriod.startAt), asc(assignmentPeriod.id));

    return rows.map((row) => ({
      id: row.id,
      commissionId: row.commissionId,
      commissionTitle: row.commissionTitle,
      clientName: row.clientName,
      category: row.category,
      status: row.status,
      assignmentType: row.assignmentType,
      assignmentTitle: row.assignmentTitle,
      employee: row.employeeName
        ? [row.employeeName, row.employeeLastname].filter(Boolean).join(' ')
        : null,
      startAt: fromDb(String(row.startAt)),
      endAt: fromDb(String(row.endAt)),
    }));
  }

  /**
   * Each day of a job between `from` and `to` (included) with everything
   * known about it, for the calendar feeds: only `employeeId`'s jobs when
   * given.
   */
  async feed(
    from: string,
    to: string,
    employeeId?: number,
  ): Promise<FeedPeriod[]> {
    const rows = await this.db
      .select({
        period: assignmentPeriod,
        assignment,
        commission,
        client,
        location,
        employeeName: user.name,
        employeeLastname: user.lastname,
      })
      .from(assignmentPeriod)
      .innerJoin(assignment, eq(assignment.id, assignmentPeriod.assignmentId))
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .innerJoin(client, eq(client.id, commission.clientId))
      .leftJoin(location, eq(location.id, commission.locationId))
      .leftJoin(user, eq(user.id, assignment.employeeId))
      .where(
        and(
          lt(assignmentPeriod.startAt, `${addDay(to)} 00:00:00`),
          gt(assignmentPeriod.endAt, `${from} 00:00:00`),
          employeeId === undefined
            ? undefined
            : eq(assignment.employeeId, employeeId),
        ),
      )
      .orderBy(asc(assignmentPeriod.startAt), asc(assignmentPeriod.id));

    // Which day of its job each one is: all the job's days, also outside the window
    const ids = [...new Set(rows.map((row) => row.assignment.id))];
    const days = ids.length
      ? await this.db
          .select({
            id: assignmentPeriod.id,
            assignmentId: assignmentPeriod.assignmentId,
          })
          .from(assignmentPeriod)
          .where(inArray(assignmentPeriod.assignmentId, ids))
          .orderBy(asc(assignmentPeriod.startAt), asc(assignmentPeriod.id))
      : [];
    const dayOf = (row: (typeof rows)[number]) => {
      const own = days.filter((day) => day.assignmentId === row.assignment.id);
      return {
        day: own.findIndex((day) => day.id === row.period.id) + 1,
        days: own.length,
      };
    };

    return rows.map((row) => ({
      id: row.period.id,
      startAt: fromDb(String(row.period.startAt)),
      endAt: fromDb(String(row.period.endAt)),
      ...dayOf(row),
      assignment: {
        id: row.assignment.id,
        type: row.assignment.type,
        title: row.assignment.title,
        description: row.assignment.description,
        status: row.assignment.status,
        amount:
          row.assignment.amount === null ? null : Number(row.assignment.amount),
        employeeId: row.assignment.employeeId,
        employee: row.employeeName
          ? [row.employeeName, row.employeeLastname].filter(Boolean).join(' ')
          : null,
      },
      commission: {
        id: row.commission.id,
        title: row.commission.title,
        description: row.commission.description,
        category: row.commission.category,
        status: row.commission.status,
      },
      client: {
        name: row.client.name,
        contactName: row.client.contactName,
        email: row.client.email,
        telephone: row.client.telephone,
        address: address(row.client),
      },
      location: row.location
        ? {
            name: row.location.name,
            address: address(row.location),
            latitude: row.location.latitude,
            longitude: row.location.longitude,
            notes: row.location.notes,
          }
        : null,
    }));
  }

  /**
   * The dashboard: a fiscal year's figures (this one when left out), and the
   * coming commissions `userId` works on (an assignment of theirs with a day
   * still to come).
   */
  async dashboard(
    userId: number,
    fiscalYear?: number,
  ): Promise<DashboardResponseDto> {
    const year = fiscalYear ?? Number(localNow().slice(0, 4));
    const inYear = (day: SQL) =>
      and(gte(day, `${year}-01-01`), lt(day, `${year + 1}-01-01`));

    // Each assignment once, on the day its commission is booked: when that
    // ends
    const thisYear = await this.db
      .select({
        amount: assignment.amount,
        invoicedAt: commission.invoicedAt,
        day: commissionDay,
      })
      .from(assignment)
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .where(
        and(
          inArray(commission.status, [...COUNTED_STATUSES]),
          ne(assignment.status, 'cancelled'),
          inYear(commissionDay),
        ),
      );
    const total = (rows: typeof thisYear) =>
      rows.reduce((sum, a) => sum + Number(a.amount ?? 0), 0);

    // The year's costs, by the day they're booked on: what of each counts
    // for the work
    const costs = await this.db
      .select({
        date: costDay,
        amount: cost.amount,
        amountIncludesVat: cost.amountIncludesVat,
        vatRate: cost.vatRate,
        professionalUse: cost.professionalUse,
        vatDeduction: cost.vatDeduction,
        validVatInvoice: cost.validVatInvoice,
      })
      .from(cost)
      .where(inYear(costDay));
    const costTotal = (rows: typeof costs) =>
      rows.reduce((sum, c) => sum + costFigures(c).businessCost, 0);

    // Their days still to come, soonest first
    const periods = await this.db
      .select({
        commission,
        clientName: client.name,
        city: location.city,
        type: assignment.type,
        startAt: assignmentPeriod.startAt,
        endAt: assignmentPeriod.endAt,
      })
      .from(assignmentPeriod)
      .innerJoin(assignment, eq(assignment.id, assignmentPeriod.assignmentId))
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .innerJoin(client, eq(client.id, commission.clientId))
      .leftJoin(location, eq(location.id, commission.locationId))
      .where(
        and(
          eq(assignment.employeeId, userId),
          ne(assignment.status, 'cancelled'),
          notInArray(commission.status, ['cancelled', 'declined']),
          gte(assignmentPeriod.endAt, localNow()),
        ),
      )
      .orderBy(asc(assignmentPeriod.startAt));

    const upcoming = new Map<
      number,
      DashboardResponseDto['upcoming'][number]
    >();
    for (const row of periods) {
      const c = row.commission;
      const item = upcoming.get(c.id);
      if (item) {
        item.types = sortTypes([...item.types, row.type]);
        continue;
      }
      upcoming.set(c.id, {
        id: c.id,
        title: c.title,
        status: c.status,
        client: { id: c.clientId, name: row.clientName },
        city: row.city,
        types: [row.type],
        nextStart: fromDb(String(row.startAt)),
        nextEnd: fromDb(String(row.endAt)),
      });
    }

    return {
      figures: {
        year,
        revenue: total(thisYear),
        invoiced: total(thisYear.filter((a) => a.invoicedAt)),
        // January to December, by the month its commission ends in
        monthly: Array.from({ length: 12 }, (_, i) =>
          total(
            thisYear.filter((a) => Number(String(a.day).slice(5, 7)) === i + 1),
          ),
        ),
        costs: costTotal(costs),
        monthlyCosts: Array.from({ length: 12 }, (_, i) =>
          costTotal(
            costs.filter((c) => Number(String(c.date).slice(5, 7)) === i + 1),
          ),
        ),
      },
      upcoming: [...upcoming.values()],
    };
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
    const closed = await this.fiscal.closedTest();

    return {
      ...toSummary(c, row.clientName, closed, {
        assignmentCount: assignments.length,
        assignmentTypes: sortTypes(assignments.map((a) => a.type)),
        totalAmount: assignments.reduce(
          (total, a) => total + (a.amount ?? 0),
          0,
        ),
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
    actor: Actor,
  ): Promise<CommissionResponseDto> {
    const createdBy = actor.id;
    await this.assertClient(dto.clientId);
    if (dto.locationId) await this.assertLocations([dto.locationId]);
    const assignments = dto.assignments ?? [];
    if (assignments.some((a) => a.employeeId)) assertCanAssign(actor);
    for (const input of assignments) await this.assertAssignment(input);
    await this.fiscal.assertOpen(
      lastDay(assignments.flatMap((a) => a.periods)),
    );
    if (dto.requestId !== undefined)
      await this.assertConvertible(dto.requestId);

    const added: number[] = [];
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

      for (const input of assignments) {
        added.push(await insertAssignment(tx, id, input, createdBy));
      }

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
    for (const assignmentId of added) await this.askEmployee(assignmentId);
    return this.getById(id);
  }

  async update(
    id: number,
    dto: UpdateCommissionDto,
  ): Promise<CommissionResponseDto> {
    const found = await this.getById(id);
    // In a closed quarter its client, status (other than confirmed and done)
    // and invoice stay as they are
    const counted = (status: CommissionStatus) =>
      (COUNTED_STATUSES as readonly string[]).includes(status);
    if (
      (dto.clientId !== undefined && dto.clientId !== found.client.id) ||
      (dto.status !== undefined &&
        dto.status !== found.status &&
        !(counted(dto.status) && counted(found.status))) ||
      (dto.invoicedAt !== undefined &&
        (dto.invoicedAt || null) !== found.invoicedAt)
    ) {
      await this.fiscal.assertOpen(found.bookedOn);
    }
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
    await this.fiscal.assertOpen(found.bookedOn);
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
    actor: Actor,
  ): Promise<AssignmentResponseDto> {
    const found = await this.getById(commissionId);
    if (dto.employeeId) assertCanAssign(actor);
    await this.assertAssignment(dto);
    await this.fiscal.assertOpen(
      found.bookedOn,
      lastDay([...found.assignments.flatMap((a) => a.periods), ...dto.periods]),
    );
    const id = await this.db.transaction(async (tx) => {
      const id = await insertAssignment(tx, commissionId, dto, actor.id);
      await syncDone(tx, commissionId);
      return id;
    });
    await this.askEmployee(id);
    return this.getAssignment(id);
  }

  /**
   * Changes an assignment; with `periods`, they replace the old ones. A new
   * production step goes on its track and trace.
   */
  async updateAssignment(
    id: number,
    dto: UpdateAssignmentDto,
    actor: Actor,
  ): Promise<AssignmentResponseDto> {
    const setBy = actor.id;
    const found = await this.getAssignment(id);
    // Someone else on it: only who may assign, and they're asked again
    const before = found.employee?.id ?? null;
    const reassigned =
      dto.employeeId !== undefined && (dto.employeeId ?? null) !== before;
    if (reassigned) assertCanAssign(actor);
    // Another kind of work keeps its step only when that kind has it too
    await this.assertAssignment(
      { ...dto, status: dto.status ?? found.status },
      found.type,
    );
    // Its price, days and whether it's cancelled stay in a closed quarter
    const samePeriods =
      dto.periods === undefined ||
      JSON.stringify(dto.periods.map((p) => [p.startAt, p.endAt])) ===
        JSON.stringify(found.periods.map((p) => [p.startAt, p.endAt]));
    const cancelled = (status?: AssignmentStatus) => status === 'cancelled';
    if (
      !samePeriods ||
      (dto.amount !== undefined &&
        (dto.amount === null ? null : Number(dto.amount)) !== found.amount) ||
      (dto.status !== undefined &&
        cancelled(dto.status) !== cancelled(found.status))
    ) {
      const current = await this.getById(found.commissionId);
      const others = current.assignments
        .filter((a) => a.id !== id)
        .flatMap((a) => a.periods);
      await this.fiscal.assertOpen(
        current.bookedOn,
        lastDay([...others, ...(dto.periods ?? found.periods)]),
      );
    }
    await this.db.transaction(async (tx) => {
      const changes = assignmentValues(dto);
      if (dto.title !== undefined) changes.title = dto.title.trim();
      if (reassigned) {
        Object.assign(changes, responseFor(dto.employeeId ?? null, setBy));
      }
      if (Object.keys(changes).length) {
        await tx.update(assignment).set(changes).where(eq(assignment.id, id));
      }
      if (dto.status !== undefined && dto.status !== found.status) {
        await insertStep(tx, id, dto.status, setBy);
      }
      if (dto.periods !== undefined) {
        await tx
          .delete(assignmentPeriod)
          .where(eq(assignmentPeriod.assignmentId, id));
        await insertPeriods(tx, id, dto.periods);
      }
      await syncDone(tx, found.commissionId);
    });
    if (reassigned) {
      // The one taken off it hears so (unless they did it themselves)
      if (before !== null && before !== setBy) {
        await this.tell(before, 'unassigned', id, setBy);
      }
      await this.askEmployee(id);
    }
    return this.getAssignment(id);
  }

  /**
   * The jobs `userId` is on: those waiting for their answer, and the ones
   * from a month ago on, by first day. Without prices.
   */
  async myAssignments(userId: number): Promise<MyAssignmentDto[]> {
    const monthAgo = new Date(Date.now() - 31 * 24 * 3600 * 1000)
      .toISOString()
      .slice(0, 10);
    const rows = await this.db
      .select({ id: assignment.id, lastEnd: max(assignmentPeriod.endAt) })
      .from(assignment)
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .leftJoin(
        assignmentPeriod,
        eq(assignmentPeriod.assignmentId, assignment.id),
      )
      .where(
        and(
          eq(assignment.employeeId, userId),
          notInArray(commission.status, ['cancelled', 'declined']),
        ),
      )
      .groupBy(assignment.id);
    const ids = rows
      .filter(
        (row) => !row.lastEnd || String(row.lastEnd).slice(0, 10) >= monthAgo,
      )
      .map((row) => row.id);
    const items = await this.myJobs(ids);
    // Waiting for an answer first, then by first day
    return items.sort(
      (a, b) =>
        Number(b.response === 'pending') - Number(a.response === 'pending') ||
        (a.periods[0]?.startAt ?? '').localeCompare(
          b.periods[0]?.startAt ?? '',
        ),
    );
  }

  async myAssignment(userId: number, id: number): Promise<MyAssignmentDto> {
    const [item] = await this.myJobs([id]);
    if (!item || item.employeeId !== userId) {
      throw new NotFoundException('Not one of your assignments');
    }
    return item;
  }

  /**
   * The employee's answer: available and doing it, or not (they're taken
   * off it). Who assigned them hears it.
   */
  async respond(
    userId: number,
    id: number,
    accept: boolean,
  ): Promise<MyAssignmentDto> {
    const found = await this.myAssignment(userId, id);
    if (accept && found.response !== 'pending') {
      throw new ConflictException('This assignment is not waiting for you');
    }
    const [row] = await this.db
      .select({ assignedBy: assignment.assignedBy })
      .from(assignment)
      .where(eq(assignment.id, id));
    await this.db
      .update(assignment)
      .set(
        accept
          ? { response: 'accepted', respondedAt: localNow() }
          : {
              employeeId: null,
              response: null,
              respondedAt: null,
              assignedBy: null,
            },
      )
      .where(eq(assignment.id, id));

    // Who assigned them; else every administrator and manager
    const to = row?.assignedBy
      ? [row.assignedBy]
      : (
          await this.db
            .select({ id: user.id })
            .from(user)
            .where(
              and(
                eq(user.active, 1),
                inArray(user.role, [Role.ADMINISTRATOR, Role.MANAGER]),
              ),
            )
        ).map((u) => u.id);
    for (const recipient of to.filter((r) => r !== userId)) {
      await this.tell(recipient, accept ? 'accepted' : 'declined', id, userId);
    }
    if (!accept) {
      // Off the job: what it was, without them on it
      found.employeeId = null;
      found.response = null;
      return found;
    }
    return this.myAssignment(userId, id);
  }

  // The job's employee is asked whether they're available (when it waits
  // for their answer)
  private async askEmployee(assignmentId: number) {
    const [row] = await this.db
      .select({
        employeeId: assignment.employeeId,
        response: assignment.response,
        assignedBy: assignment.assignedBy,
      })
      .from(assignment)
      .where(eq(assignment.id, assignmentId));
    if (row?.employeeId && row.response === 'pending') {
      await this.tell(row.employeeId, 'assigned', assignmentId, row.assignedBy);
    }
  }

  // A notification about a job, with what it is and when
  private async tell(
    userId: number,
    type: NotificationType,
    assignmentId: number,
    actorId: number | null,
  ) {
    const [job] = await this.db
      .select({
        title: assignment.title,
        commissionId: commission.id,
        commissionTitle: commission.title,
        startAt: min(assignmentPeriod.startAt),
      })
      .from(assignment)
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .leftJoin(
        assignmentPeriod,
        eq(assignmentPeriod.assignmentId, assignment.id),
      )
      .where(eq(assignment.id, assignmentId))
      .groupBy(assignment.id, commission.id);
    if (!job) return;
    const [actor] = actorId
      ? await this.db
          .select({ name: user.name, lastname: user.lastname })
          .from(user)
          .where(eq(user.id, actorId))
      : [];
    await this.notifications.notify({
      userId,
      type,
      actorId,
      assignmentId,
      commissionId: job.commissionId,
      data: {
        assignmentTitle: job.title,
        commissionTitle: job.commissionTitle,
        startAt: job.startAt ? fromDb(String(job.startAt)) : null,
        actorName: actor ? `${actor.name} ${actor.lastname}`.trim() : undefined,
      },
    });
  }

  // These jobs as an employee sees them: what, when, where, for whom
  private async myJobs(ids: number[]): Promise<MyAssignmentDto[]> {
    if (!ids.length) return [];
    const rows = await this.db
      .select({
        assignment,
        commission,
        clientName: client.name,
        contactName: client.contactName,
        telephone: client.telephone,
        location,
        assignerName: user.name,
        assignerLastname: user.lastname,
      })
      .from(assignment)
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .innerJoin(client, eq(client.id, commission.clientId))
      .leftJoin(location, eq(location.id, commission.locationId))
      .leftJoin(user, eq(user.id, assignment.assignedBy))
      .where(inArray(assignment.id, ids));
    const periods = await this.db
      .select()
      .from(assignmentPeriod)
      .where(inArray(assignmentPeriod.assignmentId, ids))
      .orderBy(asc(assignmentPeriod.startAt), asc(assignmentPeriod.position));
    return rows.map((row) => {
      const a = row.assignment;
      const c = row.commission;
      return {
        id: a.id,
        type: a.type,
        title: a.title,
        description: a.description,
        status: a.status,
        employeeId: a.employeeId,
        response: a.response,
        assignedBy: row.assignerName
          ? `${row.assignerName} ${row.assignerLastname ?? ''}`.trim()
          : null,
        periods: periods
          .filter((p) => p.assignmentId === a.id)
          .map((p) => ({
            id: p.id,
            startAt: fromDb(p.startAt),
            endAt: fromDb(p.endAt),
          })),
        commission: {
          id: c.id,
          title: c.title,
          description: c.description,
          category: c.category,
          status: c.status,
        },
        client: {
          name: row.clientName,
          contactName: row.contactName,
          telephone: row.telephone,
        },
        location: row.location ? toLocationResponse(row.location) : null,
      };
    });
  }

  async removeAssignment(id: number): Promise<void> {
    const found = await this.getAssignment(id);
    await this.fiscal.assertOpen(
      (await this.getById(found.commissionId)).bookedOn,
    );
    await this.db.transaction(async (tx) => {
      await tx.delete(assignment).where(eq(assignment.id, id));
      await syncDone(tx, found.commissionId);
    });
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
        employeeName: user.name,
        employeeLastname: user.lastname,
      })
      .from(assignment)
      .leftJoin(user, eq(user.id, assignment.employeeId))
      .where(inArray(assignment.commissionId, commissionIds))
      .orderBy(asc(assignment.id));
    if (!rows.length) return [];

    const periods = await this.db
      .select()
      .from(assignmentPeriod)
      .where(
        inArray(
          assignmentPeriod.assignmentId,
          rows.map((r) => r.assignment.id),
        ),
      )
      .orderBy(asc(assignmentPeriod.startAt), asc(assignmentPeriod.position));

    const steps = await this.db
      .select()
      .from(assignmentStep)
      .where(
        inArray(
          assignmentStep.assignmentId,
          rows.map((r) => r.assignment.id),
        ),
      )
      .orderBy(asc(assignmentStep.reachedAt), asc(assignmentStep.id));

    const assignments = rows.map(({ assignment: a, ...row }) => ({
      id: a.id,
      commissionId: a.commissionId,
      type: a.type,
      title: a.title,
      description: a.description,
      status: a.status,
      steps: steps
        .filter((s) => s.assignmentId === a.id)
        .map((s) => ({ step: s.step, reachedAt: fromDb(s.reachedAt) })),
      employee:
        a.employeeId !== null && row.employeeName !== null
          ? {
              id: a.employeeId,
              name: row.employeeName,
              lastname: row.employeeLastname ?? '',
            }
          : null,
      amount: a.amount === null ? null : Number(a.amount),
      response: a.response,
      periods: periods
        .filter((p) => p.assignmentId === a.id)
        .map((p) => ({
          id: p.id,
          startAt: fromDb(p.startAt),
          endAt: fromDb(p.endAt),
        })),
    }));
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

  // Periods end after they start; the step is one of its kind of work; the
  // employee exists
  private async assertAssignment(
    input: UpdateAssignmentDto,
    currentType?: AssignmentType,
  ) {
    const type = input.type ?? currentType ?? 'photo';
    if (input.status && !stepFits(input.status, type)) {
      throw new BadRequestException(
        `A ${type} assignment has no ${input.status} step`,
      );
    }
    for (const period of input.periods ?? []) {
      if (period.endAt <= period.startAt) {
        throw new BadRequestException('A period must end after it starts');
      }
    }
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
  setBy: number,
): Promise<number> {
  const [{ id }] = await tx
    .insert(assignment)
    .values({
      ...assignmentValues(input),
      ...responseFor(input.employeeId ?? null, setBy),
      commissionId,
      title: input.title.trim(),
    })
    .$returningId();
  await insertPeriods(tx, id, input.periods);
  await insertStep(tx, id, input.status ?? 'planned', setBy);
  return id;
}

/**
 * The answer an employee owes when they're put on a job: none without one,
 * already given when they put themselves on it, else theirs to give.
 */
function responseFor(
  employeeId: number | null,
  assignedBy: number,
): {
  response: AssignmentResponse | null;
  respondedAt: string | null;
  assignedBy: number | null;
} {
  if (employeeId === null) {
    return { response: null, respondedAt: null, assignedBy: null };
  }
  return employeeId === assignedBy
    ? { response: 'accepted', respondedAt: localNow(), assignedBy }
    : { response: 'pending', respondedAt: null, assignedBy };
}

function assertCanAssign(actor: Actor) {
  if (!actor.canAssign) {
    throw new ForbiddenException(
      'Only administrators and managers assign employees',
    );
  }
}

// A step on the assignment's track and trace, reached now
async function insertStep(
  tx: Tx,
  assignmentId: number,
  step: AssignmentStatus,
  setBy: number,
) {
  await tx
    .insert(assignmentStep)
    .values({ assignmentId, step, reachedAt: localNow(), setBy });
}

/** Whether a kind of work has this step (cancelled always fits). */
const stepFits = (step: AssignmentStatus, type: AssignmentType) =>
  step === 'cancelled' || ASSIGNMENT_STEPS[type].includes(step);

/**
 * A confirmed commission is done once all its assignments (the cancelled
 * left aside) are delivered, and confirmed again when one no longer is.
 */
async function syncDone(tx: Tx, commissionId: number) {
  const [found] = await tx
    .select({ status: commission.status })
    .from(commission)
    .where(eq(commission.id, commissionId));
  if (found?.status !== 'confirmed' && found?.status !== 'done') return;
  const statuses = (
    await tx
      .select({ status: assignment.status })
      .from(assignment)
      .where(eq(assignment.commissionId, commissionId))
  )
    .map((a) => a.status)
    .filter((status) => status !== 'cancelled');
  const delivered =
    statuses.length > 0 && statuses.every((status) => status === 'delivered');
  const status = delivered ? 'done' : 'confirmed';
  if (status !== found.status) {
    await tx
      .update(commission)
      .set({ status })
      .where(eq(commission.id, commissionId));
  }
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
  if (dto.invoicedAt !== undefined) changes.invoicedAt = date(dto.invoicedAt);
  if (dto.paidAt !== undefined) changes.paidAt = date(dto.paidAt);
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
  if (dto.employeeId !== undefined) changes.employeeId = dto.employeeId;
  if (dto.amount !== undefined) changes.amount = dto.amount;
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
  closed: (day: string | null) => boolean,
  extra: Pick<
    Summary,
    | 'assignmentCount'
    | 'assignmentTypes'
    | 'totalAmount'
    | 'firstStart'
    | 'lastEnd'
  >,
): Summary {
  return {
    id: c.id,
    title: c.title,
    category: c.category,
    status: c.status,
    client: { id: c.clientId, name: clientName },
    requestId: c.requestId,
    invoicedAt: c.invoicedAt ? c.invoicedAt.slice(0, 10) : null,
    paidAt: c.paidAt ? c.paidAt.slice(0, 10) : null,
    createdAt: c.createdAt,
    ...extra,
    bookedOn: extra.lastEnd ? dayOfEnd(extra.lastEnd) : null,
    locked: closed(extra.lastEnd ? dayOfEnd(extra.lastEnd) : null),
  };
}

// The day the last of these periods counts for, none without periods
const lastDay = (periods: { endAt: string }[]) => {
  const end = periods
    .map((p) => p.endAt)
    .sort()
    .at(-1);
  return end ? dayOfEnd(end) : null;
};
