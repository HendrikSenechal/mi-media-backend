import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ReferencePostDto } from '../reference/reference.dto';
import {
  AGENT_SOURCES,
  type AgentSource,
  NICHES,
  type Niche,
  PLATFORMS,
  SOURCES,
  type ContextSource,
} from './context.constants';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class ContextItemDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ enum: SOURCES })
  source: ContextSource;

  @ApiProperty({ example: 'Gentse Feesten maken programma bekend' })
  title: string;

  @ApiProperty({ nullable: true, type: String })
  summary: string | null;

  @ApiProperty({ nullable: true, type: String })
  url: string | null;

  @ApiProperty({ nullable: true, type: String, example: 'VRT NWS' })
  sourceName: string | null;

  @ApiProperty({ nullable: true, type: String, example: '2027-07-16' })
  eventDate: string | null;

  @ApiProperty({ nullable: true, type: String, example: '2027-07-27' })
  relevantUntil: string | null;

  @ApiProperty({ example: 82, description: '0-100: how much it matters to us' })
  relevance: number;

  @ApiProperty({ nullable: true, type: String })
  reason: string | null;

  @ApiProperty({ enum: PLATFORMS, isArray: true })
  platforms: string[];

  @ApiProperty({ enum: NICHES, isArray: true })
  niches: Niche[];

  @ApiProperty()
  yearly: boolean;

  @ApiProperty()
  pinned: boolean;

  @ApiProperty()
  dismissed: boolean;

  @ApiProperty()
  createdAt: string;
}

export class ContextItemListDto {
  @ApiProperty({ type: [ContextItemDto] })
  items: ContextItemDto[];

  @ApiProperty()
  total: number;
}

export class CreateContextItemDto {
  @ApiProperty({ example: 'Jubileum van een vaste klant' })
  @IsString()
  @Length(1, 255)
  title: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  summary?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '2027-09-14' })
  @IsOptional()
  @Matches(DAY, { message: 'eventDate must look like 2027-09-14' })
  eventDate?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '2027-09-30' })
  @IsOptional()
  @Matches(DAY, { message: 'relevantUntil must look like 2027-09-30' })
  relevantUntil?: string | null;

  @ApiProperty({ required: false, example: 70 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  relevance?: number;

  @ApiProperty({ required: false, enum: PLATFORMS, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(PLATFORMS, { each: true })
  platforms?: string[];

  @ApiProperty({ required: false, enum: NICHES, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(NICHES, { each: true })
  niches?: Niche[];

  @ApiProperty({
    required: false,
    description: 'Comes back every year on its date',
  })
  @IsOptional()
  @IsBoolean()
  yearly?: boolean;
}

export class UpdateContextItemDto extends PartialType(CreateContextItemDto) {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  pinned?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  dismissed?: boolean;
}

export class ContextRunDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ enum: ['running', 'ok', 'error'] })
  status: 'running' | 'ok' | 'error';

  @ApiProperty()
  startedAt: string;

  @ApiProperty({ nullable: true, type: String })
  finishedAt: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Who searched → who scored',
  })
  model: string | null;

  @ApiProperty()
  found: number;

  @ApiProperty()
  added: number;

  @ApiProperty({ nullable: true, type: String })
  message: string | null;
}

export class SourceStatusDto {
  @ApiProperty({ enum: AGENT_SOURCES })
  source: AgentSource;

  @ApiProperty()
  running: boolean;

  @ApiProperty()
  everyHours: number;

  @ApiProperty({
    description: 'Whether it looks on its own (else only on request)',
  })
  automatic: boolean;

  @ApiProperty({ nullable: true, type: ContextRunDto })
  lastRun: ContextRunDto | null;

  @ApiProperty({ nullable: true, type: String })
  nextAt: string | null;
}

export class SourceStatusListDto {
  @ApiProperty({ type: [SourceStatusDto] })
  items: SourceStatusDto[];
}

export class CalendarEntryDto {
  @ApiProperty({ example: 'gentse-feesten-2027' })
  key: string;

  @ApiProperty({ nullable: true, type: String, example: '2027-07-16' })
  date: string | null;

  @ApiProperty()
  title: string;

  @ApiProperty()
  summary: string;

  @ApiProperty()
  relevance: number;

  @ApiProperty({ enum: NICHES, isArray: true })
  niches: Niche[];

  @ApiProperty({ enum: ['holiday', 'day', 'season', 'own'] })
  kind: 'holiday' | 'day' | 'season' | 'own';

  @ApiProperty({ nullable: true, type: Number, description: 'Your own item' })
  itemId: number | null;

  @ApiProperty()
  yearly: boolean;
}

export class CalendarListDto {
  @ApiProperty({ type: [CalendarEntryDto] })
  items: CalendarEntryDto[];
}

/** A post already in the planner: what to plan around and not repeat. */
export class PlanningPostDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  title: string;

  @ApiProperty({ example: '2027-07-16T19:00' })
  plannedAt: string;

  @ApiProperty({ enum: ['suggested', 'draft', 'confirmed'] })
  status: string;

  @ApiProperty({ enum: ['manual', 'planner'] })
  origin: string;

  @ApiProperty({ enum: PLATFORMS, isArray: true })
  platforms: string[];

  @ApiProperty()
  contentType: string;

  @ApiProperty({ nullable: true, type: Number })
  commissionId: number | null;

  @ApiProperty({
    type: [String],
    description: "The pipeline's photo ids it uses",
  })
  photoRefs: string[];

  @ApiProperty({
    description: 'Untouched planner suggestion: a new run replaces it',
  })
  replaceable: boolean;
}

/** What a planner should know about us and the channels. */
export class PlanningProfileDto {
  @ApiProperty()
  business: string;

  @ApiProperty({ example: 'Europe/Brussels' })
  timezone: string;

  @ApiProperty({ example: 'nl' })
  language: string;

  @ApiProperty({ enum: NICHES, isArray: true })
  niches: string[];

  @ApiProperty({
    example: { event: 'event', other: 'general' },
    description: "A commission's (album's) category as a niche",
  })
  nicheOfCategory: Record<string, string>;

  @ApiProperty({ enum: PLATFORMS, isArray: true })
  platforms: string[];

  @ApiProperty({ example: ['photo', 'carousel', 'video', 'story', 'text'] })
  contentTypes: string[];

  @ApiProperty({ example: { instagram: 2200 } })
  captionLimits: Record<string, number>;

  @ApiProperty({ example: 20 })
  maxPhotos: number;

  @ApiProperty({
    example: 40,
    description: 'From this relevance on, an item counts',
  })
  usefulFrom: number;
}

export class PlanningContextDto {
  @ApiProperty()
  from: string;

  @ApiProperty()
  to: string;

  @ApiProperty({ description: 'When this was put together' })
  generatedAt: string;

  @ApiProperty({ type: PlanningProfileDto })
  profile: PlanningProfileDto;

  @ApiProperty({
    type: [ContextItemDto],
    description:
      'Still usable then, and useful or pinned; pinned first, then by relevance',
  })
  items: ContextItemDto[];

  @ApiProperty({ type: [CalendarEntryDto] })
  calendar: CalendarEntryDto[];

  @ApiProperty({
    type: 'object',
    additionalProperties: {
      type: 'array',
      items: { $ref: '#/components/schemas/ReferencePostDto' },
    },
    description:
      'Per platform the newest active reference posts (at most 15): examples of the tone for writing captions',
  })
  references: Record<string, ReferencePostDto[]>;

  @ApiProperty({
    type: [PlanningPostDto],
    description:
      'Posts from 30 days before from up to to: to plan around and not repeat',
  })
  posts: PlanningPostDto[];
}
