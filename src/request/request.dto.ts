import { ApiProperty, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { type RequestSource } from '../drizzle/schema';
import { CreateLocationDto } from '../location/location.dto';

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

/** A place picked from Google's suggestions, next to its address as text. */
export class RequestPlaceDto extends PickType(CreateLocationDto, [
  'name',
  'street',
  'houseNumber',
  'postalCode',
  'city',
  'country',
  'latitude',
  'longitude',
  'googlePlaceId',
] as const) {}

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

  @ApiProperty({
    required: false,
    type: RequestPlaceDto,
    description: 'The billing address, when it was picked from the suggestions',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => RequestPlaceDto)
  billingPlace?: RequestPlaceDto;

  @ApiProperty({
    required: false,
    type: RequestPlaceDto,
    description: 'The location, when it was picked from the suggestions',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => RequestPlaceDto)
  locationPlace?: RequestPlaceDto;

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

/** What was sent, to look up from the commission that was made of it. */
export class RequestSourceDto {
  @ApiProperty({
    enum: ['occasion', 'work', 'date', 'place', 'budget', 'details'],
  })
  about: RequestSource['about'];

  @ApiProperty({ example: 12 })
  start: number;

  @ApiProperty({ example: 40 })
  end: number;
}

export class RequestResponseDto {
  @ApiProperty()
  id: number;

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

  @ApiProperty({ nullable: true, type: String })
  billingAddress: string | null;

  @ApiProperty({ nullable: true, type: String })
  location: string | null;

  @ApiProperty({ type: [RequestEventDayDto] })
  eventDays: RequestEventDayDto[];

  @ApiProperty({
    type: [RequestSourceDto],
    description: 'The passages of the message the commission was read from',
  })
  sources: RequestSourceDto[];

  @ApiProperty()
  createdAt: string;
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
