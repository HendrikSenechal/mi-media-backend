import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  CONTENT_TYPES,
  type ContentType,
  MAX_PHOTOS,
  ORIGINS,
  type Origin,
  PLATFORMS,
  type Platform,
  POST_STATUSES,
  type PostStatus,
} from './social.constants';

// Local (Belgian) date and time: 2027-06-12T14:00
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export class CreateSocialPostDto {
  @ApiProperty({ example: 'Aftermovie Club Volta' })
  @IsString()
  @Length(1, 255)
  title: string;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 'Wat een nacht! 🎉 Alle foto’s staan online.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  caption?: string | null;

  @ApiProperty({ enum: PLATFORMS, isArray: true, example: ['instagram'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PLATFORMS.length)
  @ArrayUnique()
  @IsIn(PLATFORMS, { each: true })
  platforms: Platform[];

  @ApiProperty({ enum: CONTENT_TYPES, example: 'carousel' })
  @IsIn(CONTENT_TYPES)
  contentType: ContentType;

  @ApiProperty({ enum: POST_STATUSES, required: false, example: 'draft' })
  @IsOptional()
  @IsIn(POST_STATUSES)
  status?: PostStatus;

  @ApiProperty({ example: '2027-06-12T19:00' })
  @Matches(DATETIME, { message: 'plannedAt must look like 2027-06-12T19:00' })
  plannedAt: string;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 'Foto 12 als cover',
  })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    description: 'The album (commission) its photos come from',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  commissionId?: number | null;
}

export class UpdateSocialPostDto extends PartialType(CreateSocialPostDto) {}

/** A photo of the pipeline in a post: a reference, the photo stays on the NAS. */
export class SocialPostPhotoDto {
  @ApiProperty({
    example: 'album-2027-03-14/IMG_0412',
    description: "The photo's id in the pipeline",
  })
  @IsString()
  @Length(1, 255)
  ref: string;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    example: 'https://nas.mircophoto.be/thumbs/IMG_0412.jpg',
    description: 'A thumbnail the webapp can show (served by the NAS)',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_tld: false })
  @MaxLength(1000)
  thumbnailUrl: string | null = null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    example: 'dancefloor',
    description: 'The photo type the pipeline gave it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  category: string | null = null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: Number,
    example: 1.42,
    description: 'Its personalised aesthetic score',
  })
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  score: number | null = null;
}

/** One suggested post from the content planner. */
export class SuggestedPostDto {
  @ApiProperty({ example: 'Throwback: Gentse Feesten in Club Volta' })
  @IsString()
  @Length(1, 255)
  title: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  caption?: string | null;

  @ApiProperty({ enum: PLATFORMS, isArray: true, example: ['instagram'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(PLATFORMS.length)
  @ArrayUnique()
  @IsIn(PLATFORMS, { each: true })
  platforms: Platform[];

  @ApiProperty({ enum: CONTENT_TYPES, example: 'carousel' })
  @IsIn(CONTENT_TYPES)
  contentType: ContentType;

  @ApiProperty({
    example: '2027-07-16T19:00',
    description: 'Local (Belgian) time',
  })
  @Matches(DATETIME, { message: 'plannedAt must look like 2027-06-12T19:00' })
  plannedAt: string;

  @ApiProperty({ type: [SocialPostPhotoDto], required: false })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_PHOTOS)
  @ValidateNested({ each: true })
  @Type(() => SocialPostPhotoDto)
  photos?: SocialPostPhotoDto[];

  @ApiProperty({
    required: false,
    nullable: true,
    description: 'The album (commission) the photos come from',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  commissionId?: number | null;

  @ApiProperty({
    type: [Number],
    required: false,
    description: 'The context items it builds on',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  contextItemIds?: number[];

  @ApiProperty({
    required: false,
    nullable: true,
    description: 'Why: shown to the team',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string | null;
}

/**
 * The planner's suggestions for the days from–to: they replace its earlier
 * suggestions there that nobody took over yet, so a run can be repeated.
 */
export class ReplaceSuggestionsDto {
  @ApiProperty({ example: '2027-07-01' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must look like 2027-07-01' })
  from: string;

  @ApiProperty({ example: '2027-07-31' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must look like 2027-07-31' })
  to: string;

  @ApiProperty({
    example: 'siglip2-base/heads-2027-04-02/planner-0.1',
    description: 'The models that made them (stored with each post)',
  })
  @IsString()
  @Length(1, 255)
  modelVersion: string;

  @ApiProperty({ type: [SuggestedPostDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SuggestedPostDto)
  posts: SuggestedPostDto[];
}

export class ReplaceSuggestionsResultDto {
  @ApiProperty({ description: 'Earlier suggestions removed' })
  removed: number;

  @ApiProperty({ description: 'New suggestions added' })
  added: number;

  @ApiProperty({ type: [Number] })
  ids: number[];
}

export class SocialPostCommissionDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ example: 'Club Volta: Gentse Feesten' })
  title: string;
}

export class SocialPostContextDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  title: string;
}

export class SocialPostAuthorDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ example: 'Hendrik Senechal' })
  name: string;
}

export class SocialPostResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  title: string;

  @ApiProperty({ nullable: true, type: String })
  caption: string | null;

  @ApiProperty({ enum: PLATFORMS, isArray: true })
  platforms: Platform[];

  @ApiProperty({ enum: CONTENT_TYPES })
  contentType: ContentType;

  @ApiProperty({ enum: POST_STATUSES })
  status: PostStatus;

  @ApiProperty({ example: '2027-06-12T19:00' })
  plannedAt: string;

  @ApiProperty({ nullable: true, type: String })
  notes: string | null;

  @ApiProperty({ nullable: true, type: SocialPostAuthorDto })
  createdBy: SocialPostAuthorDto | null;

  @ApiProperty({ enum: ORIGINS })
  origin: Origin;

  @ApiProperty({ nullable: true, type: SocialPostCommissionDto })
  commission: SocialPostCommissionDto | null;

  @ApiProperty({ type: [SocialPostPhotoDto] })
  photos: SocialPostPhotoDto[];

  @ApiProperty({
    type: [SocialPostContextDto],
    description: 'The context items it builds on (those that still exist)',
  })
  context: SocialPostContextDto[];

  @ApiProperty({ nullable: true, type: String })
  reason: string | null;

  @ApiProperty({ nullable: true, type: String })
  modelVersion: string | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class SocialPostListResponseDto {
  @ApiProperty({ type: [SocialPostResponseDto] })
  items: SocialPostResponseDto[];

  @ApiProperty({ example: 12 })
  total: number;
}
