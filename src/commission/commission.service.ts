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
  isNotNull,
  isNull,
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
import { alias } from 'drizzle-orm/mysql-core';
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
  categorySetting,
  deliveryTerm,
  location,
  request,
  standardRate,
  user,
  userSkill,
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
import { toLocationResponse } from '../location/location.service';
import {
  ASSIGNMENT_STEPS,
  AssignmentConflictDto,
  AssignmentInputDto,
  AssignmentResponseDto,
  CalendarItemDto,
  COMMISSION_STATUSES,
  CommissionResponseDto,
  CommissionSummaryDto,
  CreateCommissionDto,
  DashboardResponseDto,
  DeliveryDto,
  OWN_CATEGORIES,
  type OwnCategory,
  DeliveryTermsDto,
  DoubleBookingDto,
  EmployeeOptionDto,
  StandardRatesDto,
  MyAssignmentDto,
  OwedListDto,
  PeriodInputDto,
  UpdateAssignmentDto,
  UpdateCommissionDto,
} from './commission.dto';
import {
  addDays,
  daysBetween,
  deliveryDay,
  hourlyFee,
  localNow,
  owedPerPerson,
  toDb,
} from './commission.rules';
import { type OpenJob, recommend } from './commission.recommend';
import { periodsKey, stillFilled } from './commission.filled';
import { settleCommissions } from './commission.settle';

// Who does something: assigning employees, and their fees, is for
// administrators and managers
export interface Actor {
  id: number;
  canAssign: boolean;
}

// While a commission can still go ahead, someone is suggested for its jobs
const SUGGESTING: CommissionStatus[] = ['new', 'offer', 'confirmed'];

// Commissions that no longer take place: their jobs don't clash with others
const INACTIVE_COMMISSION: CommissionStatus[] = ['cancelled', 'declined'];

// Two sides of a double booking: a period of one job, and one of another job
// of the same person
const ownPeriod = alias(assignmentPeriod, 'own_period');
const ownJob = alias(assignment, 'own_job');
const ownCommission = alias(commission, 'own_commission');
const decliner = alias(user, 'decliner');
const otherPeriod = alias(assignmentPeriod, 'other_period');
const otherJob = alias(assignment, 'other_job');
const otherCommission = alias(commission, 'other_commission');

// Roles that can do an assignment (clients can't)
const EMPLOYEE_ROLES = [
  Role.ADMINISTRATOR,
  Role.MANAGER,
  Role.EDITOR,
  Role.EMPLOYEE,
];

// "2027-06-12T14:00" <-> "2027-06-12 14:00:00" (DATETIME, local time)
const fromDb = (value: string) => value.slice(0, 16).replace(' ', 'T');
const date = (value: string | null | undefined) =>
  value ? `${value} 00:00:00` : null;

// The day after "2027-06-30": "2027-07-01"
const addDay = (day: string) => {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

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

// Days until delivery, as long as none are saved in the settings
const DEFAULT_TERMS = { photo: 3, clips: 7, video: 21 };

// The commissions whose assignments count as revenue
const COUNTED_STATUSES = [
  'confirmed',
  'delivered',
  'invoiced',
  'paid',
  'done',
] as const;
// Of those, the ones with their invoice sent
const INVOICED_STATUSES: CommissionStatus[] = ['invoiced', 'paid', 'done'];

/**
 * The day a commission counts on in the figures: the end of its last period
 * (one ending at midnight on the day before), null without periods.
 */
const commissionDay = sql<
  string | null
>`(SELECT DATE(MAX(${assignmentPeriod.endAt}) - INTERVAL 1 SECOND) FROM ${assignmentPeriod} INNER JOIN ${assignment} ON ${assignment.id} = ${assignmentPeriod.assignmentId} WHERE ${assignment.commissionId} = ${commission.id})`;

type Tx = Parameters<Parameters<DatabaseProvider['transaction']>[0]>[0];

export const COMMISSION_SORTS = ['date', 'status'] as const;
export type CommissionSort = (typeof COMMISSION_SORTS)[number];

// Sorted by status: as they follow each other, what fell through at the end
const LOST_STATUSES: CommissionStatus[] = ['declined', 'cancelled'];
const STATUS_ORDER = [
  ...COMMISSION_STATUSES.filter((status) => !LOST_STATUSES.includes(status)),
  ...LOST_STATUSES,
];

export interface CommissionFilter {
  search?: string;
  status?: CommissionStatus;
  clientId?: number;
  // Only those with a job for one of these people
  employeeIds?: number[];
  // A day (2026-11-03): the commissions that take place nearest to it first
  near?: string;
  // By day (what's next first, then what's past), or by status and then by day;
  // without it, the newest made first
  sort?: CommissionSort;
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
    if (filter.employeeIds?.length) {
      conditions.push(
        inArray(
          commission.id,
          this.db
            .select({ id: assignment.commissionId })
            .from(assignment)
            .where(inArray(assignment.employeeId, filter.employeeIds)),
        ),
      );
    }
    const term = filter.search?.trim();
    if (term) {
      const pattern = `%${term.replace(/[\\%_]/g, '\\$&')}%`;
      conditions.push(
        or(like(commission.title, pattern), like(client.name, pattern))!,
      );
    }

    const where = conditions.length ? and(...conditions) : undefined;
    const firstStart = sql`MIN(${assignmentPeriod.startAt})`;
    const past = sql`MAX(${assignmentPeriod.endAt}) < ${localNow()}`;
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
        ...(filter.sort === 'status'
          ? [
              sql`FIELD(${commission.status}, ${sql.join(
                STATUS_ORDER.map((status) => sql`${status}`),
                sql`, `,
              )})`,
            ]
          : []),
        ...(filter.sort
          ? [
              // Without days last; what's still to come from the nearest on,
              // what's past from the latest back
              sql`${firstStart} IS NULL`,
              past,
              sql`CASE WHEN ${past} THEN NULL ELSE ${firstStart} END`,
              desc(firstStart),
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
            total: sum(jobRevenue),
            fees: sum(
              sql`case when (${assignment.status} <> 'cancelled' and ${commission.status} not in ('cancelled', 'declined')) or ${assignment.feePaidAt} is not null then coalesce(${assignment.fee}, 0) + coalesce(${assignment.travelFee}, 0) else 0 end`,
            ),
          })
          .from(assignment)
          .innerJoin(commission, eq(commission.id, assignment.commissionId))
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
    const feesOf = (id: number) =>
      counts
        .filter((c) => c.commissionId === id)
        .reduce((total, c) => total + Number(c.fees ?? 0), 0);
    const typesOf = (id: number) =>
      sortTypes(counts.filter((c) => c.commissionId === id).map((c) => c.type));

    const items = rows.map((row) =>
      toSummary(row.commission, row.clientName, {
        assignmentCount: countOf(row.commission.id),
        assignmentTypes: typesOf(row.commission.id),
        totalAmount: totalOf(row.commission.id),
        totalFees: feesOf(row.commission.id),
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
        employeeId: assignment.employeeId,
        employeeName: user.name,
        employeeLastname: user.lastname,
        employeeColour: user.calendarColour,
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
      employeeId: row.employeeId,
      employeeColour: row.employeeColour,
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
   * The dashboard: this year's figures (only with `withFigures`), and the
   * coming commissions `userId` works on (an assignment of theirs with a day
   * still to come).
   */
  async dashboard(
    userId: number,
    withFigures: boolean,
  ): Promise<DashboardResponseDto> {
    const year = Number(localNow().slice(0, 4));
    const inYear = (day: SQL) =>
      and(gte(day, `${year}-01-01`), lt(day, `${year + 1}-01-01`));

    // Each assignment once, on the day its commission ends
    const thisYear: {
      amount: number | null;
      status: CommissionStatus;
      day: string | null;
    }[] = withFigures
      ? await this.db
          .select({
            amount: sql<number>`${jobRevenue}`,
            status: commission.status,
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
          )
      : [];
    const total = (rows: typeof thisYear) =>
      rows.reduce((sum, a) => sum + Number(a.amount ?? 0), 0);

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
      figures: withFigures
        ? {
            year,
            revenue: total(thisYear),
            invoiced: total(
              thisYear.filter((a) => INVOICED_STATUSES.includes(a.status)),
            ),
            // January to December, by the month its commission ends in
            monthly: Array.from({ length: 12 }, (_, i) =>
              total(
                thisYear.filter(
                  (a) => Number(String(a.day).slice(5, 7)) === i + 1,
                ),
              ),
            ),
          }
        : null,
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

    const c = row.commission;
    const assignments = await this.assignmentsOf([id]);
    const periods = assignments.flatMap((a) => a.periods);
    if (SUGGESTING.includes(c.status)) await this.addSuggestions(assignments);

    // Confirmed: looked over, so no longer worth telling apart
    const open = ['new', 'offer'].includes(c.status);
    if (!open) for (const a of assignments) a.auto = [];
    return {
      ...toSummary(c, row.clientName, {
        assignmentCount: assignments.length,
        assignmentTypes: sortTypes(assignments.map((a) => a.type)),
        totalAmount: assignments.reduce(
          (total, a) =>
            total +
            (a.amount ?? 0) +
            (a.status !== 'cancelled' || a.feePaidAt ? (a.travelFee ?? 0) : 0),
          0,
        ),
        totalFees: assignments
          .filter(
            (a) =>
              (a.status !== 'cancelled' &&
                !INACTIVE_COMMISSION.includes(c.status)) ||
              a.feePaidAt,
          )
          .reduce((total, a) => total + (a.fee ?? 0) + (a.travelFee ?? 0), 0),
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
      agent: c.agentStatus && {
        status: c.agentStatus,
        notes: c.agentReport?.notes ?? null,
        // What was added in the meantime isn't extra any more
        upsell: (c.agentReport?.upsell ?? []).filter(
          (extra) => !assignments.some((a) => a.type === extra.type),
        ),
      },
      auto: open
        ? stillFilled(c.agentFilled, {
            title: c.title,
            description: c.description,
            category: c.category,
            location: c.locationId,
          })
        : [],
      assignments,
    };
  }

  /** A new commission with its assignments. */
  async create(
    dto: CreateCommissionDto,
    actor: Actor,
  ): Promise<CommissionResponseDto> {
    const createdBy = actor.id;
    await this.assertClient(dto.clientId);
    if (dto.locationId) await this.assertLocations([dto.locationId]);
    const assignments = (dto.assignments ?? []).map((a) => withHourlyFee(a));
    if (assignments.some((a) => a.employeeId || setsFee(a))) {
      assertCanAssign(actor);
    }
    for (const input of assignments) {
      await this.assertAssignment(input);
      assertTerms(input);
    }

    const added: number[] = [];
    const id = await this.db.transaction(async (tx) => {
      const [{ id }] = await tx
        .insert(commission)
        .values({
          ...commissionValues(dto),
          clientId: dto.clientId,
          title: dto.title.trim(),
          createdBy,
        })
        .$returningId();

      for (const input of assignments) {
        added.push(await insertAssignment(tx, id, input, createdBy));
      }

      await settleCommissions(tx, id);
      return id;
    });
    for (const assignmentId of added) await this.askEmployee(assignmentId);
    if (dto.status === 'confirmed') await this.askSuggested(id, actor);
    return this.getById(id);
  }

  /**
   * Changes a commission. Once the client confirms, whoever is suggested for
   * the jobs nobody is on yet is asked straight away.
   */
  async update(
    id: number,
    dto: UpdateCommissionDto,
    actor: Actor,
  ): Promise<CommissionResponseDto> {
    const before = await this.getById(id);
    if (dto.clientId !== undefined) await this.assertClient(dto.clientId);
    if (dto.locationId) await this.assertLocations([dto.locationId]);
    const changes = commissionValues(dto);
    if (dto.title !== undefined) changes.title = dto.title.trim();
    if (dto.clientId !== undefined) changes.clientId = dto.clientId;
    if (Object.keys(changes).length) {
      await this.db.transaction(async (tx) => {
        await tx.update(commission).set(changes).where(eq(commission.id, id));
        await takeOver(tx, id);
        await settleCommissions(tx, id);
      });
    }
    if (
      dto.status === 'confirmed' &&
      ['new', 'offer', ...INACTIVE_COMMISSION].includes(before.status)
    ) {
      await this.askSuggested(id, actor);
    }
    return this.getById(id);
  }

  /** Deletes a commission, its assignments and the request it came from. */
  async remove(id: number): Promise<void> {
    const found = await this.getById(id);
    await this.db.transaction(async (tx) => {
      await tx.delete(commission).where(eq(commission.id, id));
      if (found.requestId !== null) {
        await tx.delete(request).where(eq(request.id, found.requestId));
      }
    });
  }

  async addAssignment(
    commissionId: number,
    input: AssignmentInputDto,
    actor: Actor,
  ): Promise<AssignmentResponseDto> {
    const dto = withHourlyFee(input);
    await this.getById(commissionId);
    if (dto.employeeId || setsFee(dto)) assertCanAssign(actor);
    await this.assertAssignment(dto);
    assertTerms(dto);
    const id = await this.db.transaction(async (tx) => {
      const id = await insertAssignment(tx, commissionId, dto, actor.id);
      await takeOver(tx, commissionId);
      await settleCommissions(tx, commissionId);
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
    input: UpdateAssignmentDto,
    actor: Actor,
  ): Promise<AssignmentResponseDto> {
    const setBy = actor.id;
    const found = await this.getAssignment(id);
    const dto = withHourlyFee(input, found);
    // Someone else on it: only who may assign, and they're asked again
    const before = found.employee?.id ?? null;
    const reassigned =
      dto.employeeId !== undefined && (dto.employeeId ?? null) !== before;
    // Its fee changes only by who may assign (sent back unchanged is fine);
    // by the hour, the fee itself just follows the days
    const feeRate = dto.feeRate !== undefined ? dto.feeRate : found.feeRate;
    const feeChanged =
      feeRate !== found.feeRate ||
      (dto.travelPerDay !== undefined &&
        dto.travelPerDay !== found.travelPerDay) ||
      (feeRate === null &&
        dto.fee !== undefined &&
        (dto.fee ?? null) !== found.fee) ||
      (dto.travelFee !== undefined &&
        (dto.travelFee ?? null) !== found.travelFee) ||
      (dto.feePaidAt !== undefined &&
        (dto.feePaidAt || null) !== found.feePaidAt);
    if (reassigned || feeChanged) assertCanAssign(actor);
    // Another kind of work keeps its step only when that kind has it too
    await this.assertAssignment(
      { ...dto, status: dto.status ?? found.status },
      found.type,
    );
    assertTerms({
      fee: dto.fee !== undefined ? dto.fee : found.fee,
      travelFee: dto.travelFee !== undefined ? dto.travelFee : found.travelFee,
      feePaidAt: dto.feePaidAt !== undefined ? dto.feePaidAt : found.feePaidAt,
    });
    await this.db.transaction(async (tx) => {
      const changes = assignmentValues(dto);
      if (dto.title !== undefined) changes.title = dto.title.trim();
      // Another price than the agent's: no longer where it came from
      if (dto.amount !== undefined && (dto.amount ?? null) !== found.amount) {
        changes.priceBasis = null;
      }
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
      await dropFeeIfUnpaid(tx, id);
      await takeOver(tx, found.commissionId);
      await settleCommissions(tx, found.commissionId);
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
    // One answer: once confirmed, only who plans it can take you off it
    if (found.response !== 'pending') {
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
              declinedBy: userId,
              declinedAt: localNow(),
            },
      )
      .where(eq(assignment.id, id));

    // Every administrator and manager, and who assigned them (whatever
    // their role); not the one answering
    const planners = (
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
    const to = new Set(
      row?.assignedBy ? [row.assignedBy, ...planners] : planners,
    );
    to.delete(userId);
    for (const recipient of to) {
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

  /** Puts someone on a job nobody is on yet, and asks them. */
  async ask(
    id: number,
    employeeId: number,
    actor: Actor,
  ): Promise<AssignmentResponseDto> {
    assertCanAssign(actor);
    await this.getAssignment(id);
    await this.assertAssignment({ employeeId });
    if (
      !(await this.putOn(id, employeeId, responseFor(employeeId, actor.id)))
    ) {
      throw new ConflictException('Someone is on this assignment already');
    }
    return this.getAssignment(id);
  }

  // Asks everyone suggested for this commission's jobs. Chosen by rank, not
  // by themselves: whoever confirmed it still answers for their own jobs too
  private async askSuggested(id: number, actor: Actor) {
    const { assignments } = await this.getById(id);
    for (const { id: jobId, suggested } of assignments) {
      if (!suggested) continue;
      await this.putOn(jobId, suggested.id, {
        ...responseFor(suggested.id, actor.id),
        response: 'pending',
        respondedAt: null,
      });
    }
  }

  // On the job, by the hour at their own rate when it has no fee yet, and
  // asked; false when someone was on it in the meantime
  private async putOn(
    id: number,
    employeeId: number,
    answer: ReturnType<typeof responseFor>,
  ): Promise<boolean> {
    const found = await this.getAssignment(id);
    const rates = new Map(
      (
        await this.db
          .select({ id: user.id, hourlyRate: user.hourlyRate })
          .from(user)
          .where(inArray(user.id, [employeeId, found.declined?.id ?? 0]))
      ).map((person) => [person.id, person.hourlyRate]),
    );
    const hourlyRate = rates.get(employeeId) ?? null;
    // Still at the rate of the one who said no: that was theirs
    const theirs =
      found.declined !== null &&
      found.feeRate !== null &&
      found.feeRate === rates.get(found.declined.id);
    const open = !found.feePaidAt && (found.fee === null || theirs);
    const fee =
      hourlyRate === null ? null : hourlyFee(hourlyRate, found.periods);
    const done = await this.db.transaction(async (tx) => {
      const [result] = await tx
        .update(assignment)
        .set({
          employeeId,
          ...answer,
          ...(open && { fee, feeRate: fee === null ? null : hourlyRate }),
        })
        .where(and(eq(assignment.id, id), isNull(assignment.employeeId)));
      if (!result.affectedRows) return false;
      await dropFeeIfUnpaid(tx, id);
      await takeOver(tx, found.commissionId);
      await settleCommissions(tx, found.commissionId);
      return true;
    });
    if (done) await this.askEmployee(id);
    return done;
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
        fee: a.fee === null ? null : Number(a.fee),
        travelFee: a.travelFee === null ? null : Number(a.travelFee),
        feePaidAt: a.feePaidAt ? a.feePaidAt.slice(0, 10) : null,
      };
    });
  }

  async removeAssignment(id: number): Promise<void> {
    const found = await this.getAssignment(id);
    await this.db.transaction(async (tx) => {
      await tx.delete(assignment).where(eq(assignment.id, id));
      await takeOver(tx, found.commissionId);
      await settleCommissions(tx, found.commissionId);
    });
  }

  // Who does each kind of work, first in rank first: active, and no client
  private async ranks(): Promise<Record<AssignmentType, number[]>> {
    const rows = await this.db
      .select({ userId: userSkill.userId, type: userSkill.type })
      .from(userSkill)
      .innerJoin(user, eq(user.id, userSkill.userId))
      .where(and(eq(user.active, 1), inArray(user.role, EMPLOYEE_ROLES)))
      .orderBy(asc(userSkill.position), asc(userSkill.id));
    const ranks: Record<AssignmentType, number[]> = {
      photo: [],
      video: [],
      clips: [],
    };
    for (const { userId, type } of rows) ranks[type].push(userId);
    return ranks;
  }

  // The suggestion for each of these open jobs (see recommend)
  private async suggest(jobs: OpenJob[]) {
    const ranks = await this.ranks();
    const busy = new Map<number, PeriodInputDto[]>();
    const people = [...new Set(jobs.flatMap((job) => ranks[job.type]))];
    const periods = jobs.flatMap((job) => job.periods);
    if (people.length && periods.length) {
      const first = periods.map((p) => p.startAt).sort()[0];
      const last = periods
        .map((p) => p.endAt)
        .sort()
        .at(-1)!;
      const rows = await this.db
        .select({
          employeeId: assignment.employeeId,
          startAt: assignmentPeriod.startAt,
          endAt: assignmentPeriod.endAt,
        })
        .from(assignmentPeriod)
        .innerJoin(assignment, eq(assignment.id, assignmentPeriod.assignmentId))
        .innerJoin(commission, eq(commission.id, assignment.commissionId))
        .where(
          and(
            inArray(assignment.employeeId, people),
            ne(assignment.status, 'cancelled'),
            notInArray(commission.status, INACTIVE_COMMISSION),
            lt(assignmentPeriod.startAt, toDb(last)),
            gt(assignmentPeriod.endAt, toDb(first)),
          ),
        );
      for (const { employeeId, startAt, endAt } of rows) {
        const period = { startAt: fromDb(startAt), endAt: fromDb(endAt) };
        busy.set(employeeId!, [...(busy.get(employeeId!) ?? []), period]);
      }
    }
    return recommend(jobs, ranks, busy);
  }

  // Who to ask, on the jobs still to come that nobody is on
  private async addSuggestions(assignments: AssignmentResponseDto[]) {
    const now = localNow().slice(0, 16).replace(' ', 'T');
    const open = assignments.filter(
      (a) =>
        !a.employee &&
        a.status === 'planned' &&
        (!a.periods.length || a.periods.some((p) => p.endAt > now)),
    );
    if (!open.length) return;
    const found = await this.suggest(
      open.map((a) => ({
        id: a.id,
        type: a.type,
        periods: a.periods,
        declinedBy: a.declined?.id ?? null,
      })),
    );
    const ids = [...found.values()].flatMap((one) => [
      one.userId,
      ...one.passed.map((p) => p.userId),
    ]);
    if (!ids.length) return;
    const people = new Map(
      (
        await this.db
          .select({ id: user.id, name: user.name, lastname: user.lastname })
          .from(user)
          .where(inArray(user.id, ids))
      ).map((person) => [person.id, person]),
    );
    for (const job of open) {
      const one = found.get(job.id);
      const person = one && people.get(one.userId);
      if (!person) continue;
      job.suggested = {
        ...person,
        passed: one.passed.map(({ userId, reason }) => ({
          name: people.get(userId)?.name ?? '',
          reason,
        })),
      };
    }
  }

  /** What the ones suggested for these jobs would get for their hours. */
  async suggestedCosts(
    jobs: Omit<OpenJob, 'declinedBy'>[],
  ): Promise<Map<number, number>> {
    const found = await this.suggest(
      jobs.map((job) => ({ ...job, declinedBy: null })),
    );
    const costs = new Map<number, number>();
    if (!found.size) return costs;
    const rates = await this.db
      .select({ id: user.id, hourlyRate: user.hourlyRate })
      .from(user)
      .where(and(eq(user.unpaid, 0), isNotNull(user.hourlyRate)));
    for (const job of jobs) {
      const rate = rates.find((r) => r.id === found.get(job.id)?.userId);
      costs.set(job.id, hourlyFee(rate?.hourlyRate ?? 0, job.periods) ?? 0);
    }
    return costs;
  }

  /** What a job costs without earlier ones to go by; empty until set. */
  async standardRates(): Promise<StandardRatesDto> {
    const rows = await this.db.select().from(standardRate);
    const of = (type: AssignmentType) => {
      const row = rows.find((one) => one.type === type);
      return {
        perJob: row?.perJob ?? null,
        maxHours: row?.maxHours ?? null,
        perHour: row?.perHour ?? null,
      };
    };
    return {
      photo: of('photo'),
      clips: of('clips'),
      video: of('video'),
      categories: await this.perCategory((row) => ({
        perJob: row?.perJob ?? null,
        maxHours: row?.maxHours ?? null,
        perHour: row?.perHour ?? null,
      })),
    };
  }

  async saveStandardRates(dto: StandardRatesDto): Promise<StandardRatesDto> {
    await this.db.transaction(async (tx) => {
      for (const type of TYPE_ORDER) {
        const values = {
          perJob: dto[type].perJob ?? null,
          maxHours: dto[type].maxHours ?? null,
          perHour: dto[type].perHour ?? null,
        };
        await tx
          .insert(standardRate)
          .values({ type, ...values })
          .onDuplicateKeyUpdate({ set: values });
      }
      await this.saveCategories(tx, (category, type) => ({
        perJob: dto.categories[category][type].perJob ?? null,
        maxHours: dto.categories[category][type].maxHours ?? null,
        perHour: dto.categories[category][type].perHour ?? null,
      }));
    });
    return this.standardRates();
  }

  // One value per category and kind of job, from what is saved for them
  private async perCategory<T>(
    of: (row: typeof categorySetting.$inferSelect | undefined) => T,
  ) {
    const rows = await this.db.select().from(categorySetting);
    const set = (category: OwnCategory) => {
      const one = (type: AssignmentType) =>
        of(rows.find((r) => r.category === category && r.type === type));
      return { photo: one('photo'), clips: one('clips'), video: one('video') };
    };
    return Object.fromEntries(
      OWN_CATEGORIES.map((category) => [category, set(category)]),
    ) as Record<OwnCategory, Record<AssignmentType, T>>;
  }

  // Only the given columns change: rates and terms are saved apart
  private async saveCategories(
    tx: Tx,
    of: (
      category: OwnCategory,
      type: AssignmentType,
    ) => Partial<typeof categorySetting.$inferInsert>,
  ) {
    for (const category of OWN_CATEGORIES) {
      for (const type of TYPE_ORDER) {
        const values = of(category, type);
        await tx
          .insert(categorySetting)
          .values({ ...values, category, type })
          .onDuplicateKeyUpdate({ set: values });
      }
    }
  }

  /**
   * Who can do a job. Their home address and rates (for the route and the
   * fee) only go to those who set fees: administrators and managers.
   */
  async employeeOptions(by: Actor): Promise<EmployeeOptionDto[]> {
    const rows = await this.db
      .select({
        id: user.id,
        name: user.name,
        lastname: user.lastname,
        role: user.role,
        address: user.address,
        latitude: user.latitude,
        longitude: user.longitude,
        hourlyRate: user.hourlyRate,
        kmRate: user.kmRate,
        unpaid: user.unpaid,
        calendarColour: user.calendarColour,
      })
      .from(user)
      .where(and(eq(user.active, 1), inArray(user.role, EMPLOYEE_ROLES)))
      .orderBy(asc(user.name), asc(user.lastname));
    const ranks = await this.ranks();
    return rows.map(
      ({
        address,
        latitude,
        longitude,
        hourlyRate,
        kmRate,
        unpaid,
        ...rest
      }) => ({
        ...rest,
        unpaid: Boolean(unpaid),
        ranks: Object.fromEntries(
          TYPE_ORDER.filter((type) => ranks[type].includes(rest.id)).map(
            (type) => [type, ranks[type].indexOf(rest.id) + 1],
          ),
        ),
        travel: by.canAssign
          ? { address, latitude, longitude, hourlyRate, kmRate }
          : null,
      }),
    );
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
        declinerName: decliner.name,
        declinerLastname: decliner.lastname,
      })
      .from(assignment)
      .leftJoin(user, eq(user.id, assignment.employeeId))
      .leftJoin(decliner, eq(decliner.id, assignment.declinedBy))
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

    const conflicts = await this.conflictsOf(rows.map((r) => r.assignment.id));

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
      // Filled in where it matters (addSuggestions)
      suggested: null as AssignmentResponseDto['suggested'],
      amount: a.amount === null ? null : Number(a.amount),
      priceBasis: a.priceBasis,
      auto: [
        ...stillFilled(a.agentFilled, {
          title: a.title,
          description: a.description,
          periods: periodsKey(
            periods
              .filter((p) => p.assignmentId === a.id)
              .map((p) => ({
                startAt: fromDb(p.startAt),
                endAt: fromDb(p.endAt),
              })),
          ),
        }),
        // Gone as soon as someone changes the price
        ...(a.priceBasis && a.amount !== null ? ['amount'] : []),
      ],
      fee: a.fee === null ? null : Number(a.fee),
      feeRate: a.feeRate === null ? null : Number(a.feeRate),
      travelPerDay: Boolean(a.travelPerDay),
      travelFee: a.travelFee === null ? null : Number(a.travelFee),
      feePaidAt: a.feePaidAt ? a.feePaidAt.slice(0, 10) : null,
      response: a.response,
      respondedAt: a.respondedAt ? fromDb(a.respondedAt) : null,
      declined:
        a.declinedBy !== null && a.declinedAt && row.declinerName !== null
          ? {
              id: a.declinedBy,
              name: row.declinerName,
              lastname: row.declinerLastname ?? '',
              at: fromDb(a.declinedAt),
            }
          : null,
      periods: periods
        .filter((p) => p.assignmentId === a.id)
        .map((p) => ({
          id: p.id,
          startAt: fromDb(p.startAt),
          endAt: fromDb(p.endAt),
        })),
      conflicts: conflicts.get(a.id) ?? [],
    }));
    // Assignments in the order of their first day
    return assignments.sort((x, y) =>
      (x.periods[0]?.startAt ?? '').localeCompare(y.periods[0]?.startAt ?? ''),
    );
  }

  /**
   * Every double booking from `from` (a day) on: two jobs of the same
   * person whose periods overlap. Each pair of periods once, soonest first.
   */
  async doubleBookings(from: string): Promise<DoubleBookingDto[]> {
    const rows = await this.overlapping(
      and(lt(ownJob.id, otherJob.id), gt(ownPeriod.endAt, `${from} 00:00:00`))!,
    );
    const items = rows.map((row) => ({
      employee: {
        id: row.employeeId,
        name: row.employeeName,
        lastname: row.employeeLastname ?? '',
      },
      first: ownSide(row),
      second: otherSide(row),
    }));
    const start = (item: DoubleBookingDto) =>
      [item.first.startAt, item.second.startAt].sort()[0];
    return items.sort((a, b) => start(a).localeCompare(start(b)));
  }

  /**
   * What's still owed to the ones doing the jobs: every unpaid fee on a job
   * that takes place (cancelled jobs and commissions left aside), per person.
   */
  async owed(): Promise<OwedListDto> {
    const rows = await this.db
      .select({
        assignmentId: assignment.id,
        assignmentTitle: assignment.title,
        status: assignment.status,
        fee: assignment.fee,
        travelFee: assignment.travelFee,
        commissionId: commission.id,
        commissionTitle: commission.title,
        employeeId: user.id,
        employeeName: user.name,
        employeeLastname: user.lastname,
        lastEnd: max(assignmentPeriod.endAt),
      })
      .from(assignment)
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .innerJoin(user, eq(user.id, assignment.employeeId))
      .leftJoin(
        assignmentPeriod,
        eq(assignmentPeriod.assignmentId, assignment.id),
      )
      .where(
        and(
          or(gt(assignment.fee, 0), gt(assignment.travelFee, 0)),
          isNull(assignment.feePaidAt),
          eq(user.unpaid, 0),
          ne(assignment.status, 'cancelled'),
          notInArray(commission.status, INACTIVE_COMMISSION),
        ),
      )
      .groupBy(assignment.id, commission.id, user.id);

    return owedPerPerson(
      rows.map((row) => ({
        assignmentId: row.assignmentId,
        assignmentTitle: row.assignmentTitle,
        commissionId: row.commissionId,
        commissionTitle: row.commissionTitle,
        status: row.status,
        fee: Number(row.fee ?? 0),
        travelFee: Number(row.travelFee ?? 0),
        lastEnd: row.lastEnd ? fromDb(String(row.lastEnd)) : null,
        employee: {
          id: row.employeeId,
          name: row.employeeName,
          lastname: row.employeeLastname ?? '',
        },
      })),
      fromDb(localNow()),
    );
  }

  /**
   * Marks these assignments' fees as paid (on `paidAt`, today when left
   * out); ones already paid keep their day. Every one needs a fee.
   */
  async payFees(ids: number[], paidAt?: string): Promise<OwedListDto> {
    const today = localNow().slice(0, 10);
    if (paidAt && paidAt > today) {
      throw new BadRequestException('A fee cannot be paid in the future');
    }
    const unique = [...new Set(ids)];
    const found = await this.db
      .select({ id: assignment.id })
      .from(assignment)
      .where(
        and(
          inArray(assignment.id, unique),
          or(isNotNull(assignment.fee), isNotNull(assignment.travelFee)),
        ),
      );
    const missing = unique.filter((id) => !found.some((f) => f.id === id));
    if (missing.length) {
      throw new BadRequestException(
        `No fee to pay on assignment ${missing.join(', ')}`,
      );
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(assignment)
        .set({ feePaidAt: date(paidAt ?? today) })
        .where(
          and(inArray(assignment.id, unique), isNull(assignment.feePaidAt)),
        );
      await settleCommissions(tx);
    });
    return this.owed();
  }

  /**
   * The deliveries still to make for confirmed commissions that are late or
   * due within `within` days, most urgent first. A job is due its kind's
   * delivery term after its last day.
   */
  async deliveries(within: number): Promise<DeliveryDto[]> {
    const today = localNow().slice(0, 10);
    const terms = await this.deliveryTerms();
    const rows = await this.db
      .select({
        assignment,
        lastEnd: max(assignmentPeriod.endAt),
        commissionTitle: commission.title,
        category: commission.category,
        clientId: client.id,
        clientName: client.name,
        employeeName: user.name,
        employeeLastname: user.lastname,
      })
      .from(assignment)
      // Without days there's nothing to count from
      .innerJoin(
        assignmentPeriod,
        eq(assignmentPeriod.assignmentId, assignment.id),
      )
      .innerJoin(commission, eq(commission.id, assignment.commissionId))
      .innerJoin(client, eq(client.id, commission.clientId))
      .leftJoin(user, eq(user.id, assignment.employeeId))
      .where(
        and(
          notInArray(assignment.status, ['delivered', 'cancelled']),
          eq(commission.status, 'confirmed'),
        ),
      )
      .groupBy(assignment.id, commission.id, client.id, user.id);

    const limit = addDays(today, within);
    const due = rows
      .map((row) => ({
        ...row,
        due: deliveryDay(
          fromDb(String(row.lastEnd)),
          (row.category === 'other'
            ? null
            : terms.categories[row.category][row.assignment.type]) ??
            terms[row.assignment.type],
        ),
      }))
      .filter((row) => row.due <= limit)
      .sort(
        (a, b) =>
          a.due.localeCompare(b.due) || a.assignment.id - b.assignment.id,
      );

    return due.map(({ assignment: a, ...row }) => ({
      assignmentId: a.id,
      assignmentTitle: a.title,
      type: a.type,
      status: a.status,
      commissionId: a.commissionId,
      commissionTitle: row.commissionTitle,
      client: { id: row.clientId, name: row.clientName },
      employee:
        a.employeeId !== null && row.employeeName !== null
          ? {
              id: a.employeeId,
              name: row.employeeName,
              lastname: row.employeeLastname ?? '',
            }
          : null,
      due: row.due,
      daysLeft: daysBetween(today, row.due),
    }));
  }

  /** Days until delivery per kind of work; the defaults until saved. */
  async deliveryTerms(): Promise<DeliveryTermsDto> {
    const [row] = await this.db
      .select({
        photo: deliveryTerm.photo,
        clips: deliveryTerm.clips,
        video: deliveryTerm.video,
      })
      .from(deliveryTerm)
      .limit(1);
    return {
      ...(row ?? DEFAULT_TERMS),
      categories: await this.perCategory((one) => one?.deliveryDays ?? null),
    };
  }

  async saveDeliveryTerms(dto: DeliveryTermsDto): Promise<DeliveryTermsDto> {
    const values = { photo: dto.photo, clips: dto.clips, video: dto.video };
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: deliveryTerm.id })
        .from(deliveryTerm)
        .limit(1);
      if (row) {
        await tx
          .update(deliveryTerm)
          .set(values)
          .where(eq(deliveryTerm.id, row.id));
      } else {
        await tx.insert(deliveryTerm).values(values);
      }
      await this.saveCategories(tx, (category, type) => ({
        deliveryDays: dto.categories[category][type] ?? null,
      }));
    });
    return this.deliveryTerms();
  }

  /**
   * Per assignment, the other jobs of its employee that overlap one of its
   * periods: its double bookings.
   */
  private async conflictsOf(
    ids: number[],
  ): Promise<Map<number, AssignmentConflictDto[]>> {
    const found = new Map<number, AssignmentConflictDto[]>();
    if (!ids.length) return found;
    const rows = await this.overlapping(inArray(ownJob.id, ids));
    const seen = new Set<string>();
    for (const row of rows) {
      // An other period overlapping several of its own counts once
      const key = `${row.ownId}:${row.otherPeriodId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.set(row.ownId, [...(found.get(row.ownId) ?? []), otherSide(row)]);
    }
    return found;
  }

  /**
   * Pairs of periods of two different jobs of the same person that overlap,
   * where `condition` holds. Cancelled jobs, and the jobs of cancelled or
   * declined commissions, never clash.
   */
  private overlapping(condition: SQL) {
    return this.db
      .select({
        ownId: ownJob.id,
        ownTitle: ownJob.title,
        ownCommissionId: ownCommission.id,
        ownCommissionTitle: ownCommission.title,
        ownStartAt: ownPeriod.startAt,
        ownEndAt: ownPeriod.endAt,
        otherId: otherJob.id,
        otherTitle: otherJob.title,
        otherCommissionId: otherCommission.id,
        otherCommissionTitle: otherCommission.title,
        otherPeriodId: otherPeriod.id,
        otherStartAt: otherPeriod.startAt,
        otherEndAt: otherPeriod.endAt,
        employeeId: user.id,
        employeeName: user.name,
        employeeLastname: user.lastname,
      })
      .from(ownPeriod)
      .innerJoin(ownJob, eq(ownJob.id, ownPeriod.assignmentId))
      .innerJoin(ownCommission, eq(ownCommission.id, ownJob.commissionId))
      .innerJoin(
        otherJob,
        and(
          eq(otherJob.employeeId, ownJob.employeeId),
          ne(otherJob.id, ownJob.id),
        ),
      )
      .innerJoin(
        otherPeriod,
        and(
          eq(otherPeriod.assignmentId, otherJob.id),
          lt(otherPeriod.startAt, ownPeriod.endAt),
          gt(otherPeriod.endAt, ownPeriod.startAt),
        ),
      )
      .innerJoin(otherCommission, eq(otherCommission.id, otherJob.commissionId))
      .innerJoin(user, eq(user.id, ownJob.employeeId))
      .where(
        and(
          condition,
          ne(ownJob.status, 'cancelled'),
          ne(otherJob.status, 'cancelled'),
          notInArray(ownCommission.status, INACTIVE_COMMISSION),
          notInArray(otherCommission.status, INACTIVE_COMMISSION),
        ),
      )
      .orderBy(
        asc(ownPeriod.startAt),
        asc(otherPeriod.startAt),
        asc(otherPeriod.id),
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
  await dropFeeIfUnpaid(tx, id);
  return id;
}

/**
 * Someone changed it before the agent was done with it: it's theirs now, and
 * the agent leaves it alone.
 */
async function takeOver(tx: Tx, id: number) {
  await tx
    .update(commission)
    .set({ agentStatus: null })
    .where(and(eq(commission.id, id), eq(commission.agentStatus, 'pending')));
}

/**
 * Someone who works without pay gets no fee: whatever fee an open job of
 * theirs still has goes (one already paid stays, as what happened).
 */
async function dropFeeIfUnpaid(tx: Tx, id: number) {
  await tx
    .update(assignment)
    .set({ fee: null, feeRate: null, travelFee: null })
    .where(
      and(
        eq(assignment.id, id),
        isNull(assignment.feePaidAt),
        inArray(
          assignment.employeeId,
          tx.select({ id: user.id }).from(user).where(eq(user.unpaid, 1)),
        ),
      ),
    );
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
  declinedBy?: null;
  declinedAt?: null;
} {
  if (employeeId === null) {
    return { response: null, respondedAt: null, assignedBy: null };
  }
  // Someone on it again: who said no before no longer matters
  const fresh = { declinedBy: null, declinedAt: null };
  return employeeId === assignedBy
    ? { response: 'accepted', respondedAt: localNow(), assignedBy, ...fresh }
    : { response: 'pending', respondedAt: null, assignedBy, ...fresh };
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
  // Done follows by itself from paid (settleCommissions)
  if (dto.status !== undefined)
    changes.status = dto.status === 'done' ? 'paid' : dto.status;
  if (dto.locationId !== undefined) changes.locationId = dto.locationId;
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
  if (dto.fee !== undefined) changes.fee = dto.fee;
  if (dto.feeRate !== undefined) changes.feeRate = dto.feeRate;
  if (dto.travelFee !== undefined) changes.travelFee = dto.travelFee;
  if (dto.travelPerDay !== undefined)
    changes.travelPerDay = dto.travelPerDay ? 1 : 0;
  if (dto.feePaidAt !== undefined) changes.feePaidAt = date(dto.feePaidAt);
  return changes;
}

/**
 * Paid by the hour: the fee follows from the rate and the job's days,
 * whatever amount came with it. One that's already paid stays what was paid,
 * unless its rate changes. A fixed amount stays as given.
 */
function withHourlyFee<T extends UpdateAssignmentDto>(
  dto: T,
  found?: AssignmentResponseDto,
): T {
  const before = found?.feeRate ?? null;
  const rate = dto.feeRate !== undefined ? dto.feeRate : before;
  if (rate === null) return dto;
  const paid =
    dto.feePaidAt !== undefined
      ? found?.feePaidAt && dto.feePaidAt
      : found?.feePaidAt;
  const fee =
    paid && rate === before
      ? found!.fee
      : hourlyFee(rate, dto.periods ?? found?.periods ?? []);
  return { ...dto, fee };
}

/** Whether these values set a fee or its payment (not just leave them empty). */
const setsFee = (dto: UpdateAssignmentDto) =>
  (dto.fee !== undefined && dto.fee !== null) ||
  (dto.feeRate !== undefined && dto.feeRate !== null) ||
  (dto.travelFee !== undefined && dto.travelFee !== null) ||
  dto.travelPerDay === false ||
  (dto.feePaidAt !== undefined && dto.feePaidAt !== null);

/** A fee is paid only when there is one. */
function assertTerms(values: {
  fee?: number | null;
  travelFee?: number | null;
  feePaidAt?: string | null;
}) {
  const none = (value?: number | null) => value === undefined || value === null;
  if (values.feePaidAt && none(values.fee) && none(values.travelFee)) {
    throw new BadRequestException('A fee can only be paid when there is one');
  }
}

/**
 * What a job brings in: its price and the mileage allowance, which
 * the client always pays back (of a cancelled job only when it was paid, as with the fees).
 */
const jobRevenue = sql`coalesce(${assignment.amount}, 0) + case when ${assignment.status} <> 'cancelled' or ${assignment.feePaidAt} is not null then coalesce(${assignment.travelFee}, 0) else 0 end`;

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
    | 'assignmentCount'
    | 'assignmentTypes'
    | 'totalAmount'
    | 'totalFees'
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
    createdAt: c.createdAt,
    ...extra,
  };
}

// The two jobs of a double booking, each with its overlapping period
type Overlap = {
  ownId: number;
  ownTitle: string;
  ownCommissionId: number;
  ownCommissionTitle: string;
  ownStartAt: string;
  ownEndAt: string;
  otherId: number;
  otherTitle: string;
  otherCommissionId: number;
  otherCommissionTitle: string;
  otherStartAt: string;
  otherEndAt: string;
};
const ownSide = (row: Overlap): AssignmentConflictDto => ({
  assignmentId: row.ownId,
  assignmentTitle: row.ownTitle,
  commissionId: row.ownCommissionId,
  commissionTitle: row.ownCommissionTitle,
  startAt: fromDb(String(row.ownStartAt)),
  endAt: fromDb(String(row.ownEndAt)),
});
const otherSide = (row: Overlap): AssignmentConflictDto => ({
  assignmentId: row.otherId,
  assignmentTitle: row.otherTitle,
  commissionId: row.otherCommissionId,
  commissionTitle: row.otherCommissionTitle,
  startAt: fromDb(String(row.otherStartAt)),
  endAt: fromDb(String(row.otherEndAt)),
});
