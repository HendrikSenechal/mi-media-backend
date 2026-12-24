import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ColorMode, Role, Theme } from '../common/enums';

import { type AssignmentType, CALENDAR_COLOUR } from '../drizzle/schema';

export class PublicUserResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'admin@mimedia.be' })
  email: string;

  @ApiProperty({ example: 'Mirco' })
  name: string;

  @ApiProperty({ example: 'Peeters' })
  lastname: string;

  @ApiProperty({ example: Role.ADMINISTRATOR, enum: Role })
  role: Role;

  @ApiProperty({ example: Theme.MIMEDIA, enum: Theme })
  theme: Theme;

  @ApiProperty({ example: ColorMode.LIGHT, enum: ColorMode })
  colorMode: ColorMode;

  @ApiProperty({
    example: 'https://...signed-url...',
    nullable: true,
    type: String,
    description: 'Signed URL of the profile picture, or null',
  })
  avatarUrl: string | null;

  @ApiProperty({
    example: 'Graslei 7, 9000 Gent',
    nullable: true,
    type: String,
    description: 'Where they leave from for a job',
  })
  address: string | null;

  @ApiProperty({ example: 51.054342, nullable: true, type: Number })
  latitude: number | null;

  @ApiProperty({ example: 3.717424, nullable: true, type: Number })
  longitude: number | null;
}

// Send only what changes
export class UpdateUserSettingsRequestDto {
  @ApiProperty({ required: false, example: Theme.HSSTUDIO, enum: Theme })
  @IsOptional()
  @IsEnum(Theme)
  theme?: Theme;

  @ApiProperty({ required: false, example: ColorMode.DARK, enum: ColorMode })
  @IsOptional()
  @IsEnum(ColorMode)
  colorMode?: ColorMode;
}

// The signed-in user's own name and email; send only what changes
export class UpdateUserProfileRequestDto {
  @ApiProperty({ required: false, example: 'Mirco' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name?: string;

  @ApiProperty({ required: false, example: 'Buyls' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  lastname?: string;

  @ApiProperty({ required: false, example: 'mirco@mimedia.be' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 'Graslei 7, 9000 Gent',
    description: 'Where they leave from for a job; null clears it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 51.054342 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiProperty({ required: false, nullable: true, example: 3.717424 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;
}

export class ChangePasswordRequestDto {
  @ApiProperty({ example: 'old-password' })
  @IsString()
  @IsNotEmpty()
  currentPassword: string;

  @ApiProperty({ example: 'a-new-password' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword: string;
}

// ---- User management (administrators) ----

export class ManagedUserResponseDto extends PublicUserResponseDto {
  @ApiProperty({
    example: true,
    description: 'Whether the account can sign in',
  })
  active: boolean;

  @ApiProperty({
    example: 45,
    nullable: true,
    type: Number,
    description: 'What they get per hour on a job',
  })
  hourlyRate: number | null;

  @ApiProperty({
    example: 0.43,
    nullable: true,
    type: Number,
    description: 'What they get per kilometre travelled (there and back)',
  })
  kmRate: number | null;

  @ApiProperty({
    example: false,
    description: 'Works without pay: their jobs carry no fee',
  })
  unpaid: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '#0b8043',
    description:
      'Their colour in the calendars (hex); empty: given automatically',
  })
  calendarColour: string | null;

  @ApiProperty({
    enum: ['photo', 'video', 'clips'],
    isArray: true,
    description: 'The kinds of work they can do',
  })
  skills: AssignmentType[];
}

/** Who does each kind of work (user ids), first in rank first. */
export class RankingDto {
  @ApiProperty({ type: [Number], example: [1, 21, 24] })
  photo: number[];

  @ApiProperty({ type: [Number] })
  clips: number[];

  @ApiProperty({ type: [Number] })
  video: number[];
}

export class SaveRankingDto {
  @ApiProperty({ type: [Number], example: [1, 21, 24] })
  @IsArray()
  @IsInt({ each: true })
  userIds: number[];
}

export class UserListResponseDto {
  @ApiProperty({ type: [ManagedUserResponseDto] })
  items: ManagedUserResponseDto[];
}

export class CreateUserRequestDto {
  @ApiProperty({ example: 'noah@mimedia.be' })
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ example: 'Noah' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({ example: 'Bianchi' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  lastname: string;

  @ApiProperty({ example: Role.EDITOR, enum: Role })
  @IsEnum(Role)
  role: Role;

  @ApiProperty({ example: 'a-first-password' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 'Graslei 7, 9000 Gent',
    description: 'Where they leave from for a job; null clears it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 51.054342 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiProperty({ required: false, nullable: true, example: 3.717424 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiProperty({ required: false, nullable: true, example: 45 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  hourlyRate?: number | null;

  @ApiProperty({ required: false, nullable: true, example: 0.43 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999)
  kmRate?: number | null;

  @ApiProperty({
    required: false,
    example: false,
    description: 'Works without pay: their jobs carry no fee',
  })
  @IsOptional()
  @IsBoolean()
  unpaid?: boolean;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    example: '#0b8043',
  })
  @IsOptional()
  @Matches(CALENDAR_COLOUR, {
    message: 'calendarColour must be a hex colour like #0b8043',
  })
  calendarColour?: string | null;

  @ApiProperty({
    required: false,
    enum: ['photo', 'video', 'clips'],
    isArray: true,
    description: 'The kinds of work they can do',
  })
  @IsOptional()
  @IsArray()
  @IsIn(['photo', 'video', 'clips'], { each: true })
  skills?: AssignmentType[];
}

export class UpdateManagedUserRequestDto {
  @ApiProperty({ required: false, example: 'Noah' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name?: string;

  @ApiProperty({ required: false, example: 'Bianchi' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  lastname?: string;

  @ApiProperty({ required: false, example: 'noah@mimedia.be' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiProperty({ required: false, example: Role.EDITOR, enum: Role })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiProperty({ required: false, example: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 'Graslei 7, 9000 Gent',
    description: 'Where they leave from for a job; null clears it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 51.054342 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiProperty({ required: false, nullable: true, example: 3.717424 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiProperty({ required: false, nullable: true, example: 45 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  hourlyRate?: number | null;

  @ApiProperty({ required: false, nullable: true, example: 0.43 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999)
  kmRate?: number | null;

  @ApiProperty({
    required: false,
    example: false,
    description: 'Works without pay: their jobs carry no fee',
  })
  @IsOptional()
  @IsBoolean()
  unpaid?: boolean;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    example: '#0b8043',
  })
  @IsOptional()
  @Matches(CALENDAR_COLOUR, {
    message: 'calendarColour must be a hex colour like #0b8043',
  })
  calendarColour?: string | null;

  @ApiProperty({
    required: false,
    enum: ['photo', 'video', 'clips'],
    isArray: true,
    description: 'The kinds of work they can do',
  })
  @IsOptional()
  @IsArray()
  @IsIn(['photo', 'video', 'clips'], { each: true })
  skills?: AssignmentType[];
}

export class SetUserPasswordRequestDto {
  @ApiProperty({ example: 'a-new-password' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword: string;
}
