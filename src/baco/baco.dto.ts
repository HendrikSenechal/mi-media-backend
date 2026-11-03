import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

export class BacoClickDto {
  @ApiProperty({ example: 12 })
  id: number;

  @ApiProperty({ example: '2026-11-02 21:14:03', description: 'UTC' })
  clickedAt: string;

  @ApiProperty({ nullable: true, type: String, example: 'Hendrik Senechal' })
  clickedBy: string | null;
}

export class BacoSettingsDto {
  @ApiProperty({
    example: 8,
    description: "The hour (Belgian time) at which a new day of Baco's starts",
  })
  @IsInt()
  @Min(0)
  @Max(23)
  resetHour: number;

  @ApiProperty({
    nullable: true,
    type: Number,
    example: 9.5,
    description: 'What one Baco costs on average, in euro; empty: no price',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999999)
  price: number | null;
}

export class BacoCountResponseDto extends BacoSettingsDto {
  @ApiProperty({ example: 42, description: 'Every Baco so far' })
  total: number;

  @ApiProperty({
    type: [BacoClickDto],
    description: "Today's, since the last reset hour, newest first",
  })
  recent: BacoClickDto[];

  @ApiProperty({
    example: 3,
    description: "Today's, since the last reset hour",
  })
  today: number;

  @ApiProperty({
    example: '2026-11-02 07:00:00',
    description: 'When today started (the last reset hour), UTC',
  })
  todayFrom: string;

  @ApiProperty({ example: 2026, description: "Today's year" })
  year: number;

  @ApiProperty({ example: 1240, description: "That year's Baco's" })
  yearCount: number;

  @ApiProperty({
    example: '2025-11-04',
    description: 'The first day in `daily`',
  })
  dailyFrom: string;

  @ApiProperty({
    type: [Number],
    example: [0, 2, 5, 0],
    description:
      "The past year's Baco's per day, today last (365 days); a day starts at the reset hour (Belgian time)",
  })
  daily: number[];
}
