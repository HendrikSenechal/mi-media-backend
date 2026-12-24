import { ApiProperty } from '@nestjs/swagger';
import {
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
import { type CalendarDayKind } from '../drizzle/schema';

const KINDS: CalendarDayKind[] = ['holiday', 'day', 'season'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A day of the calendar, on its next date. */
export class CalendarDayDto {
  @ApiProperty({ example: 'christmas', description: 'Unique in the list' })
  key: string;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: "An own day's id; null for a fixed one",
  })
  id: number | null;

  @ApiProperty({ example: '2027-12-25' })
  date: string;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '2027-05-03',
    description: 'The date an own day was put on (its first)',
  })
  startDate: string | null;

  @ApiProperty()
  yearly: boolean;

  @ApiProperty({ example: 'Kerstmis' })
  title: string;

  @ApiProperty()
  summary: string;

  @ApiProperty({ enum: KINDS })
  kind: CalendarDayKind;

  @ApiProperty({ example: 70, description: 'For social media, 0-100' })
  relevance: number;

  @ApiProperty({
    example: 150,
    description: 'What a job on that day costs, in percent of its price',
  })
  percentage: number;

  @ApiProperty({ description: 'A fixed day that was removed' })
  hidden: boolean;

  @ApiProperty({ description: 'A fixed day that differs from how it came' })
  changed: boolean;
}

export class CalendarDayListDto {
  @ApiProperty({ type: [CalendarDayDto] })
  items: CalendarDayDto[];
}

/** What can be changed about every day. */
export class CalendarDayFieldsDto {
  @ApiProperty({ example: 'Kerstmis' })
  @IsString()
  @Length(1, 255)
  title: string;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  summary?: string | null;

  @ApiProperty({ example: 70 })
  @IsInt()
  @Min(0)
  @Max(100)
  relevance: number;

  @ApiProperty({ example: 150 })
  @IsInt()
  @Min(0)
  @Max(1000)
  percentage: number;
}

/** A fixed day: its date is worked out every year. */
export class SaveFixedDayDto extends CalendarDayFieldsDto {
  @ApiProperty({ required: false, description: 'Removed from the calendar' })
  @IsOptional()
  @IsBoolean()
  hidden?: boolean;
}

/** One of your own. */
export class SaveOwnDayDto extends CalendarDayFieldsDto {
  @ApiProperty({ example: '2027-05-03' })
  @Matches(DATE, { message: 'date must look like 2027-05-03' })
  date: string;

  @ApiProperty()
  @IsBoolean()
  yearly: boolean;

  @ApiProperty({ enum: ['holiday', 'day'] })
  @IsIn(['holiday', 'day'])
  kind: CalendarDayKind;
}
