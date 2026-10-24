import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ColorMode, Role, Theme } from '../common/enums';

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
}

export class SetUserPasswordRequestDto {
  @ApiProperty({ example: 'a-new-password' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword: string;
}
