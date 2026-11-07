import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  ValidateNested,
} from 'class-validator';

// converted: turned into a commission (only by converting, not by hand)
export const REQUEST_STATUSES = ['new', 'handled', 'converted'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
const SETTABLE_STATUSES = ['new', 'handled'] as const;

export class RequestEventDayDto {
  @ApiProperty({ example: '2026-10-03T14:30' })
  @IsString()
  @MaxLength(20)
  start: string;

  @ApiProperty({ required: false, example: '2026-10-03T23:00' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  end?: string;
}

/** What the website's contact form sends (the same fields as the email). */
export class CreateRequestDto {
  @ApiProperty({ example: 'Lotte' })
  @IsString()
  @Length(1, 255)
  firstName: string;

  @ApiProperty({ required: false, example: 'Peeters' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  surname?: string;

  @ApiProperty({ example: 'lotte@example.com' })
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ required: false, example: '+32 470 12 34 56' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;

  @ApiProperty({ example: 'Wij trouwen volgend jaar...' })
  @IsString()
  @Length(1, 5000)
  message: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  companyName?: string;

  @ApiProperty({ required: false, example: 'BE0123.456.749' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  vatNumber?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  billingAddress?: string;

  @ApiProperty({ required: false, example: 'Kasteel van Laarne' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  location?: string;

  @ApiProperty({ required: false, type: [RequestEventDayDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RequestEventDayDto)
  eventDays?: RequestEventDayDto[];

  @ApiProperty({ required: false, example: '/nl/foto/wedding' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  page?: string;

  @ApiProperty({ required: false, enum: ['nl', 'en'] })
  @IsOptional()
  @IsIn(['nl', 'en'])
  lang?: string;

  // Sent from a client's own form link: the request is theirs
  @ApiProperty({ required: false, description: "A client's form link token" })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  clientToken?: string;

  // Hidden field in the form: people leave it empty, bots fill it in
  @ApiProperty({ required: false, description: 'Spam trap: must stay empty' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  website?: string;
}

export class UpdateRequestDto {
  @ApiProperty({ required: false, enum: SETTABLE_STATUSES })
  @IsOptional()
  @IsIn(SETTABLE_STATUSES)
  status?: (typeof SETTABLE_STATUSES)[number];

  @ApiProperty({
    required: false,
    nullable: true,
    example: 3,
    description: 'Link to this client; null unlinks',
  })
  @IsOptional()
  @IsInt()
  clientId?: number | null;
}

export class RequestClientDto {
  @ApiProperty({ example: 3 })
  id: number;

  @ApiProperty({ example: 'Bakkerij Janssens' })
  name: string;
}

export class RequestSuggestionDto {
  @ApiProperty({ example: 3 })
  id: number;

  @ApiProperty({ example: 'Bakkerij Janssens' })
  name: string;

  @ApiProperty({ enum: ['company', 'private'] })
  type: 'company' | 'private';

  @ApiProperty({ nullable: true, type: String })
  city: string | null;

  @ApiProperty({
    enum: ['vat', 'email'],
    description: 'A company by VAT number, a private client by email',
  })
  matchedBy: 'vat' | 'email';
}

export class RequestResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ enum: ['booking', 'question'] })
  type: 'booking' | 'question';

  @ApiProperty({ enum: REQUEST_STATUSES })
  status: RequestStatus;

  @ApiProperty()
  firstName: string;

  @ApiProperty({ nullable: true, type: String })
  surname: string | null;

  @ApiProperty()
  email: string;

  @ApiProperty({ nullable: true, type: String })
  phone: string | null;

  @ApiProperty()
  message: string;

  @ApiProperty({ nullable: true, type: String })
  companyName: string | null;

  @ApiProperty({ nullable: true, type: String })
  vatNumber: string | null;

  @ApiProperty({ nullable: true, type: String, example: 'BE0123456749' })
  vatNormalized: string | null;

  @ApiProperty({ nullable: true, type: String })
  billingAddress: string | null;

  @ApiProperty({ nullable: true, type: String })
  location: string | null;

  @ApiProperty({ type: [RequestEventDayDto] })
  eventDays: RequestEventDayDto[];

  @ApiProperty({ nullable: true, type: String })
  page: string | null;

  @ApiProperty({ nullable: true, type: String })
  language: string | null;

  @ApiProperty({ nullable: true, type: RequestClientDto })
  client: RequestClientDto | null;

  @ApiProperty({
    nullable: true,
    type: RequestClientDto,
    description: 'The commission it was converted to',
  })
  commission: { id: number; title: string } | null;

  @ApiProperty({ nullable: true, enum: ['vat', 'email', 'manual'] })
  linkedBy: 'vat' | 'email' | 'manual' | 'link' | null;

  @ApiProperty({
    type: [RequestSuggestionDto],
    description:
      'Clients it may belong to, while it has none (only on a single request)',
  })
  suggestions: RequestSuggestionDto[];

  @ApiProperty()
  createdAt: string;

  @ApiProperty()
  updatedAt: string;
}

export class RequestListResponseDto {
  @ApiProperty({ type: [RequestResponseDto] })
  items: RequestResponseDto[];

  @ApiProperty({ example: 57, description: 'All matches, over every page' })
  total: number;
}

export class RequestCountResponseDto {
  @ApiProperty({ example: 2, description: 'Requests with status new' })
  new: number;
}

/** A client's details for their form link: step 1 filled in. */
export class RequestFormPrefillDto {
  @ApiProperty({ example: 'Architecten Janssens' })
  clientName: string;

  @ApiProperty({ example: 'Sofie' })
  firstName: string;

  @ApiProperty({ example: 'Janssens' })
  surname: string;

  @ApiProperty({ example: 'sofie@example.com' })
  email: string;

  @ApiProperty({ example: '+32 470 12 34 56' })
  phone: string;

  @ApiProperty({ description: 'Empty for a private client' })
  companyName: string;

  @ApiProperty({ example: 'BE0123456749' })
  vatNumber: string;

  @ApiProperty({ example: 'Kerkstraat 1, 9000 Gent' })
  billingAddress: string;
}
