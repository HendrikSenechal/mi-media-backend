import { ApiProperty } from '@nestjs/swagger';
import { type AssignmentType, type WorkCategory } from '../drizzle/schema';
import { LocationResponseDto } from '../location/location.dto';
import { ASSIGNMENT_TYPES, CATEGORIES } from './commission.dto';

export class ExtractedPeriodDto {
  @ApiProperty({ example: '2027-06-12T14:00' })
  startAt: string;

  @ApiProperty({ example: '2027-06-12T23:30' })
  endAt: string;
}

export class ExtractedJobDto {
  @ApiProperty({ enum: ASSIGNMENT_TYPES })
  type: AssignmentType;

  @ApiProperty({ type: String, nullable: true })
  title: string | null;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ type: [ExtractedPeriodDto] })
  periods: ExtractedPeriodDto[];

  @ApiProperty({ type: Number, nullable: true, description: 'Price in euro' })
  amount: number | null;
}

export class ExtractedClientInfoDto {
  @ApiProperty({ type: String, nullable: true })
  name: string | null;

  @ApiProperty({ type: String, nullable: true })
  contactName: string | null;

  @ApiProperty({ type: String, nullable: true })
  email: string | null;

  @ApiProperty({ type: String, nullable: true })
  phone: string | null;
}

export class ExtractedLocationInfoDto {
  @ApiProperty({ type: String, nullable: true })
  name: string | null;

  @ApiProperty({ type: String, nullable: true })
  address: string | null;
}

export class ExtractedClientDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;
}

/** What the screenshots say, for the new commission form; nothing is saved. */
export class ExtractedCommissionDto {
  @ApiProperty({ type: String, nullable: true })
  title: string | null;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ enum: CATEGORIES })
  category: WorkCategory;

  @ApiProperty({
    type: ExtractedClientDto,
    nullable: true,
    description: 'The saved client it matches',
  })
  client: ExtractedClientDto | null;

  @ApiProperty({
    type: ExtractedClientInfoDto,
    description: 'Who the client is, as read',
  })
  clientInfo: ExtractedClientInfoDto;

  @ApiProperty({
    type: LocationResponseDto,
    nullable: true,
    description: 'The saved location it matches',
  })
  location: LocationResponseDto | null;

  @ApiProperty({
    type: ExtractedLocationInfoDto,
    description: 'Where, as read',
  })
  locationInfo: ExtractedLocationInfoDto;

  @ApiProperty({ type: [ExtractedJobDto] })
  jobs: ExtractedJobDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'What is unclear or still to ask',
  })
  notes: string | null;
}
