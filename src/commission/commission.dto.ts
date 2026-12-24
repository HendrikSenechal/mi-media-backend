import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  type AgentStatus,
  type AssignmentResponse,
  type AssignmentStatus,
  type AssignmentType,
  type CommissionStatus,
  type WorkCategory,
} from '../drizzle/schema';
import { LocationResponseDto } from '../location/location.dto';

export const COMMISSION_STATUSES: CommissionStatus[] = [
  'new',
  'offer',
  'declined',
  'confirmed',
  'delivered',
  'invoiced',
  'paid',
  'done',
  'cancelled',
];
export const ASSIGNMENT_STATUSES: AssignmentStatus[] = [
  'planned',
  'shot',
  'selected',
  'edited',
  'graded',
  'delivered',
  'cancelled',
];
export const CATEGORIES: WorkCategory[] = [
  'corporate',
  'event',
  'wedding',
  'nightlife',
  'other',
];
// The ones that can have their own rates and delivery terms: 'other' always
// follows the general ones
export type OwnCategory = Exclude<WorkCategory, 'other'>;
export const OWN_CATEGORIES = CATEGORIES.filter(
  (category): category is OwnCategory => category !== 'other',
);
export const ASSIGNMENT_TYPES: AssignmentType[] = ['photo', 'video', 'clips'];

// The production steps per kind of work, in order (photos get no colour
// grade of their own: that's part of the edit). Cancelled can come anywhere.
export const ASSIGNMENT_STEPS: Record<AssignmentType, AssignmentStatus[]> = {
  photo: ['planned', 'shot', 'selected', 'edited', 'delivered'],
  video: ['planned', 'shot', 'selected', 'edited', 'graded', 'delivered'],
  clips: ['planned', 'shot', 'selected', 'edited', 'graded', 'delivered'],
};

// Local (Belgian) date and time as planned: 2027-06-12T14:00
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class PeriodInputDto {
  @ApiProperty({ example: '2027-06-12T14:00' })
  @Matches(DATETIME, { message: 'startAt must look like 2027-06-12T14:00' })
  startAt: string;

  @ApiProperty({ example: '2027-06-12T23:30' })
  @Matches(DATETIME, { message: 'endAt must look like 2027-06-12T23:30' })
  endAt: string;
}

export class AssignmentInputDto {
  @ApiProperty({ enum: ASSIGNMENT_TYPES, required: false, example: 'photo' })
  @IsOptional()
  @IsIn(ASSIGNMENT_TYPES)
  type?: AssignmentType;

  @ApiProperty({ example: 'Trouwdag' })
  @IsString()
  @Length(1, 255)
  title: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiProperty({ required: false, enum: ASSIGNMENT_STATUSES })
  @IsOptional()
  @IsIn(ASSIGNMENT_STATUSES)
  status?: AssignmentStatus;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 4,
    description: 'The employee who does it',
  })
  @IsOptional()
  @IsInt()
  employeeId?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 450,
    description: 'Its price; the commission total adds these up',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  amount?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 250,
    description:
      'What the one doing it gets for it (administrators and managers only)',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  fee?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 45,
    description:
      'Paid by the hour at this rate: the fee is then worked out from the periods, and `fee` is ignored. Null for a fixed amount (administrators and managers only)',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999)
  feeRate?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 35.2,
    description:
      'Their mileage allowance, apart from the fee (administrators and managers only)',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  travelFee?: number | null;

  @ApiProperty({
    required: false,
    description:
      'On a job of several days: whether they drive there and back every day (the default) or once (administrators and managers only)',
  })
  @IsOptional()
  @IsBoolean()
  travelPerDay?: boolean;

  @ApiProperty({
    required: false,
    nullable: true,
    example: '2027-07-05',
    description:
      'When the fee was paid to them (administrators and managers only)',
  })
  @IsOptional()
  @Matches(DATE, { message: 'feePaidAt must look like 2027-07-05' })
  feePaidAt?: string | null;

  @ApiProperty({ type: [PeriodInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => PeriodInputDto)
  periods: PeriodInputDto[];
}

export class UpdateAssignmentDto extends PartialType(AssignmentInputDto) {}

export class CommissionFieldsDto {
  @ApiProperty({ example: 'Huwelijk Lotte & Pieter' })
  @IsString()
  @Length(1, 255)
  title: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiProperty({ required: false, enum: CATEGORIES })
  @IsOptional()
  @IsIn(CATEGORIES)
  category?: WorkCategory;

  @ApiProperty({ required: false, enum: COMMISSION_STATUSES })
  @IsOptional()
  @IsIn(COMMISSION_STATUSES)
  status?: CommissionStatus;

  @ApiProperty({
    required: false,
    nullable: true,
    description: 'Where it happens',
  })
  @IsOptional()
  @IsInt()
  locationId?: number | null;
}

export class CreateCommissionDto extends CommissionFieldsDto {
  @ApiProperty({ example: 3 })
  @IsInt()
  clientId: number;

  @ApiProperty({
    type: [AssignmentInputDto],
    required: false,
    description: 'Assignments can also be added afterwards',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AssignmentInputDto)
  assignments?: AssignmentInputDto[];
}

export class UpdateCommissionDto extends PartialType(CommissionFieldsDto) {
  @ApiProperty({ required: false, example: 3 })
  @IsOptional()
  @IsInt()
  clientId?: number;
}

// ---- Responses ----

export class PeriodResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ example: '2027-06-12T14:00' })
  startAt: string;

  @ApiProperty({ example: '2027-06-12T23:30' })
  endAt: string;
}

export class EmployeeDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  lastname: string;
}

export class AssignmentStepDto {
  @ApiProperty({ enum: ASSIGNMENT_STATUSES })
  step: AssignmentStatus;

  @ApiProperty({
    example: '2027-06-13T09:12',
    description: 'When it got there (local time)',
  })
  reachedAt: string;
}

/** Another job of the same person at the same time. */
export class AssignmentConflictDto {
  @ApiProperty({ example: 87, description: 'The other assignment' })
  assignmentId: number;

  @ApiProperty({ example: 'Ceremony' })
  assignmentTitle: string;

  @ApiProperty({ example: 41 })
  commissionId: number;

  @ApiProperty({ example: 'Wedding Lotte & Pieter' })
  commissionTitle: string;

  @ApiProperty({
    example: '2027-06-12T14:00',
    description: 'Its period that overlaps (local time)',
  })
  startAt: string;

  @ApiProperty({ example: '2027-06-12T23:30' })
  endAt: string;
}

/** Who said they aren't available for a job, and when. */
export class DeclinedDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  lastname: string;

  @ApiProperty({ example: '2027-06-01T10:15' })
  at: string;
}

export class PassedEmployeeDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ enum: ['busy', 'declined'] })
  reason: 'busy' | 'declined';
}

/** Who to ask for a job: the highest in rank for it who is free then. */
export class SuggestedEmployeeDto extends EmployeeDto {
  @ApiProperty({
    type: [PassedEmployeeDto],
    description: "Those with a higher rank, and why they aren't suggested",
  })
  passed: PassedEmployeeDto[];
}

export class HolidayPriceDto {
  @ApiProperty({ example: 'Kerstmis' })
  title: string;

  @ApiProperty({ example: 150 })
  percentage: number;
}

/** Where a price the agent filled in comes from. */
export class PriceBasisDto {
  @ApiProperty({
    enum: ['history', 'rates'],
    description: 'Earlier jobs of the same kind, or the standard rates',
  })
  source: 'history' | 'rates';

  @ApiProperty({ example: 6, description: 'How many earlier jobs' })
  jobs: number;

  @ApiProperty({ nullable: true, type: String })
  reason: string | null;

  @ApiProperty({ example: 150, description: 'What holidays make of it' })
  percentage: number;

  @ApiProperty({ type: [HolidayPriceDto] })
  holidays: HolidayPriceDto[];
}

export class UpsellDto {
  @ApiProperty({ enum: ASSIGNMENT_TYPES })
  type: AssignmentType;

  @ApiProperty({ example: 'Aftermovie' })
  title: string;

  @ApiProperty()
  reason: string;

  @ApiProperty({ nullable: true, type: Number, example: 650 })
  amount: number | null;
}

/** The agent that works out a website request, and what it has to say. */
export class CommissionAgentDto {
  @ApiProperty({ enum: ['pending', 'done', 'failed'] })
  status: AgentStatus;

  @ApiProperty({ nullable: true, type: String })
  notes: string | null;

  @ApiProperty({ type: [UpsellDto] })
  upsell: UpsellDto[];
}

export class AskEmployeeDto {
  @ApiProperty({ example: 4 })
  @IsInt()
  employeeId: number;
}

/**
 * What a job costs without earlier ones to go by: per job plus per hour,
 * where the amount per job covers the first `maxHours`.
 */
export class StandardRateDto {
  @ApiProperty({ nullable: true, type: Number, example: 150 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999)
  perJob: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 4 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999)
  maxHours: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 95 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999)
  perHour: number | null;
}

/** A rate for each kind of job. */
export class RateSetDto {
  @ApiProperty({ type: StandardRateDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => StandardRateDto)
  photo: StandardRateDto;

  @ApiProperty({ type: StandardRateDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => StandardRateDto)
  clips: StandardRateDto;

  @ApiProperty({ type: StandardRateDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => StandardRateDto)
  video: StandardRateDto;
}

/** Per category its own rates; a kind of job left empty follows the general one. */
export class CategoryRatesDto {
  @ApiProperty({ type: RateSetDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => RateSetDto)
  corporate: RateSetDto;

  @ApiProperty({ type: RateSetDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => RateSetDto)
  event: RateSetDto;

  @ApiProperty({ type: RateSetDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => RateSetDto)
  wedding: RateSetDto;

  @ApiProperty({ type: RateSetDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => RateSetDto)
  nightlife: RateSetDto;
}

/** The general rates, and those of the categories that have their own. */
export class StandardRatesDto extends RateSetDto {
  @ApiProperty({ type: CategoryRatesDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => CategoryRatesDto)
  categories: CategoryRatesDto;
}

export class AssignmentResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  commissionId: number;

  @ApiProperty({ enum: ASSIGNMENT_TYPES })
  type: AssignmentType;

  @ApiProperty()
  title: string;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty({
    enum: ASSIGNMENT_STATUSES,
    description: 'Its production step, or cancelled',
  })
  status: AssignmentStatus;

  @ApiProperty({
    type: [AssignmentStepDto],
    description: 'Its track and trace: each step it reached, oldest first',
  })
  steps: AssignmentStepDto[];

  @ApiProperty({ nullable: true, type: EmployeeDto })
  employee: EmployeeDto | null;

  @ApiProperty({
    nullable: true,
    type: SuggestedEmployeeDto,
    description:
      'Who to ask, while nobody is on it; asked by itself once the commission is confirmed',
  })
  suggested: SuggestedEmployeeDto | null;

  @ApiProperty({ nullable: true, type: Number })
  amount: number | null;

  @ApiProperty({
    nullable: true,
    type: PriceBasisDto,
    description: 'Where the price comes from, when the agent set it',
  })
  priceBasis: PriceBasisDto | null;

  @ApiProperty({
    type: [String],
    example: ['title', 'amount'],
    description:
      'Which of title, description, amount and periods still are as the agent filled them in; none once the client confirmed',
  })
  auto: string[];

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'What the one doing it gets for it',
  })
  fee: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'The hourly rate the fee follows from; null: a fixed amount',
  })
  feeRate: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Their mileage allowance, apart from the fee',
  })
  travelFee: number | null;

  @ApiProperty({
    description: 'There and back every day of the job, or one trip',
  })
  travelPerDay: boolean;

  @ApiProperty({ nullable: true, type: String, example: '2027-07-05' })
  feePaidAt: string | null;

  @ApiProperty({
    enum: ['pending', 'accepted'],
    nullable: true,
    description:
      "The employee's answer: pending until they confirm they're available; none without an employee",
  })
  response: AssignmentResponse | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '2027-06-01T10:15',
    description: 'When the employee confirmed (local time)',
  })
  respondedAt: string | null;

  @ApiProperty({
    nullable: true,
    type: DeclinedDto,
    description:
      "The last one who said they aren't available, while nobody else is on it yet",
  })
  declined: DeclinedDto | null;

  @ApiProperty({ type: [PeriodResponseDto] })
  periods: PeriodResponseDto[];

  @ApiProperty({
    type: [AssignmentConflictDto],
    description:
      "The employee's other jobs at the same time (double bookings); cancelled ones left aside",
  })
  conflicts: AssignmentConflictDto[];
}

export class CommissionRefDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;
}

export class CommissionSummaryDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  title: string;

  @ApiProperty({ enum: CATEGORIES })
  category: WorkCategory;

  @ApiProperty({ enum: COMMISSION_STATUSES })
  status: CommissionStatus;

  @ApiProperty({ type: CommissionRefDto })
  client: CommissionRefDto;

  @ApiProperty({ nullable: true, type: Number })
  requestId: number | null;

  @ApiProperty({
    example: 3200,
    description:
      'The prices of its assignments added up, with the mileage allowances (always charged on to the client)',
  })
  totalAmount: number;

  @ApiProperty({
    example: 640,
    description:
      'The fees and mileage allowances of its assignments added up (of a cancelled job, or a cancelled or declined commission, only what was paid)',
  })
  totalFees: number;

  @ApiProperty()
  assignmentCount: number;

  @ApiProperty({
    enum: ASSIGNMENT_TYPES,
    isArray: true,
    description: 'The kinds of work in it',
  })
  assignmentTypes: AssignmentType[];

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'First day of any assignment',
  })
  firstStart: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Last day of any assignment',
  })
  lastEnd: string | null;

  @ApiProperty()
  createdAt: string;
}

export class CommissionResponseDto extends CommissionSummaryDto {
  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty({ nullable: true, type: LocationResponseDto })
  location: LocationResponseDto | null;

  @ApiProperty({ nullable: true, type: CommissionRefDto })
  createdBy: CommissionRefDto | null;

  @ApiProperty()
  updatedAt: string;

  @ApiProperty({
    nullable: true,
    type: CommissionAgentDto,
    description: 'Only for one that came in through the website',
  })
  agent: CommissionAgentDto | null;

  @ApiProperty({
    type: [String],
    example: ['title', 'category'],
    description:
      'Which of title, description, category and location still are as the agent filled them in; none once the client confirmed',
  })
  auto: string[];

  @ApiProperty({ type: [AssignmentResponseDto] })
  assignments: AssignmentResponseDto[];
}

export class CommissionListResponseDto {
  @ApiProperty({ type: [CommissionSummaryDto] })
  items: CommissionSummaryDto[];

  @ApiProperty({ example: 57, description: 'All matches, over every page' })
  total: number;
}

/** Where someone leaves from and what they get: for the route and the fee. */
export class EmployeeTravelDto {
  @ApiProperty({
    example: 'Graslei 7, 9000 Gent',
    nullable: true,
    type: String,
  })
  address: string | null;

  @ApiProperty({ example: 51.054342, nullable: true, type: Number })
  latitude: number | null;

  @ApiProperty({ example: 3.717424, nullable: true, type: Number })
  longitude: number | null;

  @ApiProperty({ example: 45, nullable: true, type: Number })
  hourlyRate: number | null;

  @ApiProperty({ example: 0.43, nullable: true, type: Number })
  kmRate: number | null;
}

export class EmployeeOptionDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  lastname: string;

  @ApiProperty()
  role: string;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '#039be5',
    description: 'Their chosen calendar colour; empty: given automatically',
  })
  calendarColour: string | null;

  @ApiProperty({
    example: false,
    description: 'Works without pay: their jobs carry no fee',
  })
  unpaid: boolean;

  @ApiProperty({
    example: { photo: 1, clips: 3 },
    description: 'Their rank in each kind of work they do; 1 is asked first',
  })
  ranks: Partial<Record<AssignmentType, number>>;

  @ApiProperty({
    nullable: true,
    type: EmployeeTravelDto,
    description:
      'Their address and rates: only for administrators and managers, null for editors',
  })
  travel: EmployeeTravelDto | null;
}

export class EmployeeOptionListDto {
  @ApiProperty({ type: [EmployeeOptionDto] })
  items: EmployeeOptionDto[];
}

export class DashboardFiguresDto {
  @ApiProperty({ example: 2026 })
  year: number;

  @ApiProperty({
    example: 18400,
    description:
      "The prices of this year's assignments in confirmed or finished commissions",
  })
  revenue: number;

  @ApiProperty({
    example: 6200,
    description: 'Of that, the commissions already invoiced',
  })
  invoiced: number;

  @ApiProperty({
    type: [Number],
    example: [0, 0, 1200, 3400, 2100, 4800, 3100, 0, 2600, 1200, 0, 0],
    description:
      'The revenue per month this year, January to December (by the month an assignment starts in)',
  })
  monthly: number[];
}

export class UpcomingCommissionDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  title: string;

  @ApiProperty({ enum: COMMISSION_STATUSES })
  status: CommissionStatus;

  @ApiProperty({ type: CommissionRefDto })
  client: CommissionRefDto;

  @ApiProperty({ nullable: true, type: String, example: 'Gent' })
  city: string | null;

  @ApiProperty({
    enum: ASSIGNMENT_TYPES,
    isArray: true,
    description: 'What you do in it',
  })
  types: AssignmentType[];

  @ApiProperty({
    example: '2027-06-12T14:00',
    description: 'When your next day or period in it starts',
  })
  nextStart: string;

  @ApiProperty({ example: '2027-06-12T23:00' })
  nextEnd: string;
}

export class DashboardResponseDto {
  @ApiProperty({
    type: DashboardFiguresDto,
    nullable: true,
    description:
      'Only for administrators, managers and editors; none for employees and clients',
  })
  figures: DashboardFiguresDto | null;

  @ApiProperty({
    type: UpcomingCommissionDto,
    isArray: true,
    description: 'The coming commissions you work on, soonest first',
  })
  upcoming: UpcomingCommissionDto[];
}

export class CalendarItemDto {
  @ApiProperty({ example: 311, description: 'The period' })
  id: number;

  @ApiProperty({ example: 42 })
  commissionId: number;

  @ApiProperty({ example: 'Wedding Lotte & Pieter' })
  commissionTitle: string;

  @ApiProperty({ example: 'Lotte Janssens' })
  clientName: string;

  @ApiProperty({ enum: CATEGORIES })
  category: WorkCategory;

  @ApiProperty({ enum: COMMISSION_STATUSES })
  status: CommissionStatus;

  @ApiProperty({ enum: ASSIGNMENT_TYPES })
  assignmentType: AssignmentType;

  @ApiProperty({ example: 'Ceremony and reception' })
  assignmentTitle: string;

  @ApiProperty({ nullable: true, type: String, example: 'Mirco Buyls' })
  employee: string | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    example: 7,
    description: 'Who does it: the calendar colours and sorts by them',
  })
  employeeId: number | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '#039be5',
    description: 'Their chosen calendar colour; empty: given automatically',
  })
  employeeColour: string | null;

  @ApiProperty({ example: '2027-06-12T14:00', description: 'Local time' })
  startAt: string;

  @ApiProperty({ example: '2027-06-12T23:30', description: 'Local time' })
  endAt: string;
}

export class CalendarResponseDto {
  @ApiProperty({
    type: [CalendarItemDto],
    description: 'Every period that overlaps the days asked for, by start',
  })
  items: CalendarItemDto[];
}

export class MyCommissionDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  title: string;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty({ enum: CATEGORIES })
  category: WorkCategory;

  @ApiProperty({ enum: COMMISSION_STATUSES })
  status: CommissionStatus;
}

export class MyClientDto {
  @ApiProperty()
  name: string;

  @ApiProperty({ nullable: true, type: String })
  contactName: string | null;

  @ApiProperty({ nullable: true, type: String })
  telephone: string | null;
}

/**
 * A job as the employee on it sees it: not what the client pays, but their
 * own fee.
 */
export class MyAssignmentDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ enum: ASSIGNMENT_TYPES })
  type: AssignmentType;

  @ApiProperty()
  title: string;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty({ enum: ASSIGNMENT_STATUSES })
  status: AssignmentStatus;

  @ApiProperty({ nullable: true, type: Number })
  employeeId: number | null;

  @ApiProperty({ enum: ['pending', 'accepted'], nullable: true })
  response: AssignmentResponse | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Who assigned it',
  })
  assignedBy: string | null;

  @ApiProperty({ type: [PeriodResponseDto] })
  periods: PeriodResponseDto[];

  @ApiProperty({ type: MyCommissionDto })
  commission: MyCommissionDto;

  @ApiProperty({ type: MyClientDto })
  client: MyClientDto;

  @ApiProperty({ nullable: true, type: LocationResponseDto })
  location: LocationResponseDto | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'What you get for it',
  })
  fee: number | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Your mileage allowance, apart from the fee',
  })
  travelFee: number | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '2027-07-05',
    description: 'When your fee was paid',
  })
  feePaidAt: string | null;
}

export class MyAssignmentListDto {
  @ApiProperty({ type: [MyAssignmentDto] })
  items: MyAssignmentDto[];
}

// ---- Fees owed to the ones doing the jobs ----

export class OwedJobDto {
  @ApiProperty({ example: 87, description: 'The assignment' })
  assignmentId: number;

  @ApiProperty({ example: 'Ceremony' })
  assignmentTitle: string;

  @ApiProperty({ example: 41 })
  commissionId: number;

  @ApiProperty({ example: 'Wedding Lotte & Pieter' })
  commissionTitle: string;

  @ApiProperty({ enum: ASSIGNMENT_STATUSES })
  status: AssignmentStatus;

  @ApiProperty({ example: 250, description: 'The fee (0 when none)' })
  fee: number;

  @ApiProperty({
    example: 35.2,
    description: 'The mileage allowance (0 when none)',
  })
  travelFee: number;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '2027-06-12T23:30',
    description: 'When its last day ends (local time)',
  })
  lastEnd: string | null;

  @ApiProperty({
    description:
      'The work is done (its last day is over, or it is delivered): the fee is due',
  })
  due: boolean;
}

export class OwedPersonDto {
  @ApiProperty({ type: EmployeeDto })
  employee: EmployeeDto;

  @ApiProperty({ example: 695, description: 'Every unpaid fee added up' })
  open: number;

  @ApiProperty({
    example: 445,
    description: 'Of that, the fees for work already done',
  })
  due: number;

  @ApiProperty({ type: [OwedJobDto], description: 'Soonest first' })
  jobs: OwedJobDto[];
}

export class OwedListDto {
  @ApiProperty({
    type: [OwedPersonDto],
    description: 'Everyone with an unpaid fee, by what is due',
  })
  items: OwedPersonDto[];

  @ApiProperty({ example: 695 })
  open: number;

  @ApiProperty({ example: 445 })
  due: number;
}

export class PayFeesDto {
  @ApiProperty({ type: [Number], example: [87, 91] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  assignmentIds: number[];

  @ApiProperty({
    required: false,
    example: '2027-07-05',
    description: 'The day they were paid; today when left out',
  })
  @IsOptional()
  @Matches(DATE, { message: 'paidAt must look like 2027-07-05' })
  paidAt?: string;
}

// ---- Double bookings ----

export class DoubleBookingDto {
  @ApiProperty({ type: EmployeeDto })
  employee: EmployeeDto;

  @ApiProperty({ type: AssignmentConflictDto })
  first: AssignmentConflictDto;

  @ApiProperty({ type: AssignmentConflictDto })
  second: AssignmentConflictDto;
}

export class DoubleBookingListDto {
  @ApiProperty({
    type: [DoubleBookingDto],
    description: 'Each pair of overlapping periods once, soonest first',
  })
  items: DoubleBookingDto[];
}

// ---- Deliveries ----

/** A category's own delivery terms; what's empty follows the general one. */
export class TermSetDto {
  @ApiProperty({ nullable: true, type: Number, example: 14 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  photo: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 14 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  clips: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 14 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  video: number | null;
}

export class CategoryTermsDto {
  @ApiProperty({ type: TermSetDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => TermSetDto)
  corporate: TermSetDto;

  @ApiProperty({ type: TermSetDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => TermSetDto)
  event: TermSetDto;

  @ApiProperty({ type: TermSetDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => TermSetDto)
  wedding: TermSetDto;

  @ApiProperty({ type: TermSetDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => TermSetDto)
  nightlife: TermSetDto;
}

/**
 * Days from a job's last day until it's to be delivered, per kind of work:
 * in general, and for the categories that have their own.
 */
export class DeliveryTermsDto {
  @ApiProperty({ example: 3 })
  @IsInt()
  @Min(0)
  @Max(365)
  photo: number;

  @ApiProperty({ example: 7 })
  @IsInt()
  @Min(0)
  @Max(365)
  clips: number;

  @ApiProperty({ example: 21 })
  @IsInt()
  @Min(0)
  @Max(365)
  video: number;

  @ApiProperty({ type: CategoryTermsDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => CategoryTermsDto)
  categories: CategoryTermsDto;
}

export class DeliveryDto {
  @ApiProperty({ example: 87, description: 'The assignment' })
  assignmentId: number;

  @ApiProperty({ example: 'Ceremony' })
  assignmentTitle: string;

  @ApiProperty({ enum: ASSIGNMENT_TYPES })
  type: AssignmentType;

  @ApiProperty({ enum: ASSIGNMENT_STATUSES })
  status: AssignmentStatus;

  @ApiProperty({ example: 41 })
  commissionId: number;

  @ApiProperty({ example: 'Wedding Lotte & Pieter' })
  commissionTitle: string;

  @ApiProperty({ type: CommissionRefDto })
  client: CommissionRefDto;

  @ApiProperty({ nullable: true, type: EmployeeDto })
  employee: EmployeeDto | null;

  @ApiProperty({
    example: '2027-07-10',
    description: 'Its last day plus the delivery term of its kind of work',
  })
  due: string;

  @ApiProperty({
    example: -2,
    description: 'Days left until the deadline; negative: that many days late',
  })
  daysLeft: number;
}

export class DeliveryListDto {
  @ApiProperty({
    type: [DeliveryDto],
    description:
      'Not yet delivered, late or due within the days asked for, most urgent first',
  })
  items: DeliveryDto[];
}
