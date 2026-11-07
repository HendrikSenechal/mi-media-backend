import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const CLIENT_TYPES = ['company', 'private'] as const;
export type ClientType = (typeof CLIENT_TYPES)[number];

export class CreateClientRequestDto {
  @ApiProperty({ enum: CLIENT_TYPES, example: 'company' })
  @IsIn(CLIENT_TYPES)
  type: ClientType;

  @ApiProperty({ example: 'Bakkerij Janssens' })
  @IsString()
  @Length(1, 255)
  name: string;

  @ApiProperty({ required: false, nullable: true, example: 'Els Janssens' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  contactName?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 'els@janssens.be' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: '09 123 45 67',
    description: 'Any common notation; stored as +3291234567',
  })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  telephone?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 'Veldstraat' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  street?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '12' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  houseNumber?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '9000' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 'Gent' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  city?: string | null;

  @ApiProperty({
    required: false,
    example: 'BE',
    description: 'ISO country code',
  })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  country?: string;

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

  @ApiProperty({ required: false, nullable: true, example: 'janssens.be' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  website?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: '0123.456.749',
    description: 'Belgian enterprise number, with or without dots or BE',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  enterpriseNumber?: string | null;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string | null;

  @ApiProperty({ required: false, example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiProperty({
    required: false,
    example: 12,
    description: 'Made from this website request: link it to the new client',
  })
  @IsOptional()
  @IsInt()
  requestId?: number;
}

export class UpdateClientRequestDto extends PartialType(
  CreateClientRequestDto,
) {}

export class ClientCreatorDto {
  @ApiProperty({ example: 4 })
  id: number;

  @ApiProperty({ example: 'Hendrik' })
  name: string;

  @ApiProperty({ example: 'Senechal' })
  lastname: string;
}

export class ClientResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ nullable: true, type: String, description: 'Profile picture' })
  photoUrl: string | null;

  @ApiProperty({ enum: CLIENT_TYPES })
  type: ClientType;

  @ApiProperty()
  name: string;

  @ApiProperty({ nullable: true, type: String })
  contactName: string | null;

  @ApiProperty({ nullable: true, type: String })
  email: string | null;

  @ApiProperty({ nullable: true, type: String, example: '+3291234567' })
  telephone: string | null;

  @ApiProperty({ nullable: true, type: String })
  street: string | null;

  @ApiProperty({ nullable: true, type: String })
  houseNumber: string | null;

  @ApiProperty({ nullable: true, type: String })
  postalCode: string | null;

  @ApiProperty({ nullable: true, type: String })
  city: string | null;

  @ApiProperty({ example: 'BE' })
  country: string;

  @ApiProperty({ nullable: true, type: Number })
  latitude: number | null;

  @ApiProperty({ nullable: true, type: Number })
  longitude: number | null;

  @ApiProperty({ nullable: true, type: String, example: 'https://janssens.be' })
  website: string | null;

  @ApiProperty({ nullable: true, type: String, example: '0123456749' })
  enterpriseNumber: string | null;

  @ApiProperty({ nullable: true, type: String })
  notes: string | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ nullable: true, type: ClientCreatorDto })
  createdBy: ClientCreatorDto | null;

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class ClientListResponseDto {
  @ApiProperty({ type: [ClientResponseDto] })
  items: ClientResponseDto[];

  @ApiProperty({ example: 57, description: 'All matches, over every page' })
  total: number;
}

export class AddressSuggestionDto {
  @ApiProperty({ example: 'Veldstraat 12, 9000 Gent' })
  label: string;

  @ApiProperty({ nullable: true, type: String })
  street: string | null;

  @ApiProperty({ nullable: true, type: String })
  houseNumber: string | null;

  @ApiProperty({ nullable: true, type: String })
  postalCode: string | null;

  @ApiProperty({ nullable: true, type: String })
  city: string | null;

  @ApiProperty({ example: 'BE' })
  country: string;

  @ApiProperty()
  latitude: number;

  @ApiProperty()
  longitude: number;
}

export class AddressSearchResponseDto {
  @ApiProperty({ type: [AddressSuggestionDto] })
  items: AddressSuggestionDto[];
}

/** The token in a client's own form link (/aanvraag/<token>). */
export class FormLinkDto {
  @ApiProperty({ example: '3f2a9c0e5b7d41a8b6e2c9d0f1a2b3c4' })
  token: string;
}
