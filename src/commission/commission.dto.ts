import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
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
  type AssignmentStatus,
  type CommissionStatus,
  type CommissionType,
  type CrewRole,
  type WorkCategory,
} from '../drizzle/schema';
import { LocationResponseDto } from '../location/location.dto';

export const COMMISSION_TYPES: CommissionType[] = ['project', 'contract'];
export const COMMISSION_STATUSES: CommissionStatus[] = [
  'draft',
  'confirmed',
  'done',
  'cancelled',
];
export const ASSIGNMENT_STATUSES: AssignmentStatus[] = [
  'planned',
  'confirmed',
  'done',
  'cancelled',
];
export const CATEGORIES: WorkCategory[] = [
  'corporate',
  'event',
  'wedding',
  'nightlife',
  'other',
];
export const CREW_ROLES: CrewRole[] = [
  'photographer',
  'videographer',
  'assistant',
];

// Local (Belgian) date and time as planned: 2027-06-12T14:00
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CrewInputDto {
  @ApiProperty({ example: 4 })
  @IsInt()
  userId: number;

  @ApiProperty({ enum: CREW_ROLES, required: false, example: 'photographer' })
  @IsOptional()
  @IsIn(CREW_ROLES)
  role?: CrewRole;
}

export class PeriodInputDto {
  @ApiProperty({ example: '2027-06-12T14:00' })
  @Matches(DATETIME, { message: 'startAt must look like 2027-06-12T14:00' })
  startAt: string;

  @ApiProperty({ example: '2027-06-12T23:30' })
  @Matches(DATETIME, { message: 'endAt must look like 2027-06-12T23:30' })
  endAt: string;

  @ApiProperty({ required: false, nullable: true, example: 'Dag 1: congres' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  label?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    description: "Another place that day; otherwise the assignment's",
  })
  @IsOptional()
  @IsInt()
  locationId?: number | null;

  @ApiProperty({ required: false, type: [CrewInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CrewInputDto)
  crew?: CrewInputDto[];
}

export class AssignmentInputDto {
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

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsInt()
  locationId?: number | null;

  @ApiProperty({ required: false, nullable: true, example: 450 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  amount?: number | null;

  @ApiProperty({ required: false, nullable: true, example: '2027-07-01' })
  @IsOptional()
  @Matches(DATE)
  invoicedAt?: string | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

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
  @ApiProperty({ enum: COMMISSION_TYPES })
  @IsIn(COMMISSION_TYPES)
  type: CommissionType;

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
    description: 'Project: the agreed total',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  quoteAmount?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    description: 'Contract: price per assignment',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  rateAmount?: number | null;

  @ApiProperty({ required: false, nullable: true, example: '2027-01-01' })
  @IsOptional()
  @Matches(DATE)
  startsOn?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '2027-12-31' })
  @IsOptional()
  @Matches(DATE)
  endsOn?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '2027-07-01' })
  @IsOptional()
  @Matches(DATE)
  invoicedAt?: string | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateCommissionDto extends CommissionFieldsDto {
  @ApiProperty({ example: 3 })
  @IsInt()
  clientId: number;

  @ApiProperty({
    required: false,
    example: 12,
    description: 'Made from this website request: it becomes converted',
  })
  @IsOptional()
  @IsInt()
  requestId?: number;

  @ApiProperty({ type: [AssignmentInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AssignmentInputDto)
  assignments: AssignmentInputDto[];
}

export class UpdateCommissionDto extends PartialType(CommissionFieldsDto) {
  @ApiProperty({ required: false, example: 3 })
  @IsOptional()
  @IsInt()
  clientId?: number;
}

// ---- Responses ----

export class CrewMemberDto {
  @ApiProperty()
  userId: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  lastname: string;

  @ApiProperty({ enum: CREW_ROLES })
  role: CrewRole;
}

export class PeriodResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ example: '2027-06-12T14:00' })
  startAt: string;

  @ApiProperty({ example: '2027-06-12T23:30' })
  endAt: string;

  @ApiProperty({ nullable: true, type: String })
  label: string | null;

  @ApiProperty({
    nullable: true,
    type: LocationResponseDto,
    description: 'Only when it differs from the assignment',
  })
  location: LocationResponseDto | null;

  @ApiProperty({ type: [CrewMemberDto] })
  crew: CrewMemberDto[];
}

export class AssignmentResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  commissionId: number;

  @ApiProperty()
  title: string;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty({ enum: ASSIGNMENT_STATUSES })
  status: AssignmentStatus;

  @ApiProperty({ nullable: true, type: LocationResponseDto })
  location: LocationResponseDto | null;

  @ApiProperty({ nullable: true, type: Number })
  amount: number | null;

  @ApiProperty({ nullable: true, type: String, example: '2027-07-01' })
  invoicedAt: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ type: [PeriodResponseDto] })
  periods: PeriodResponseDto[];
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

  @ApiProperty({ enum: COMMISSION_TYPES })
  type: CommissionType;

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

  @ApiProperty({ nullable: true, type: Number })
  quoteAmount: number | null;

  @ApiProperty({ nullable: true, type: Number })
  rateAmount: number | null;

  @ApiProperty({ nullable: true, type: String })
  invoicedAt: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty()
  assignmentCount: number;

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

  @ApiProperty({ nullable: true, type: String })
  startsOn: string | null;

  @ApiProperty({ nullable: true, type: String })
  endsOn: string | null;

  @ApiProperty({ nullable: true, type: CommissionRefDto })
  createdBy: CommissionRefDto | null;

  @ApiProperty()
  updatedAt: string;

  @ApiProperty({ type: [AssignmentResponseDto] })
  assignments: AssignmentResponseDto[];
}

export class CommissionListResponseDto {
  @ApiProperty({ type: [CommissionSummaryDto] })
  items: CommissionSummaryDto[];
}

export class CrewOptionDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  lastname: string;

  @ApiProperty()
  role: string;
}

export class CrewOptionListDto {
  @ApiProperty({ type: [CrewOptionDto] })
  items: CrewOptionDto[];
}
