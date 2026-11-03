import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { type CostCategory } from '../drizzle/schema';

export const COST_CATEGORIES: CostCategory[] = [
  'equipment',
  'travel',
  'software',
  'subcontracting',
  'other',
];

export class CostCommissionDto {
  @ApiProperty({ example: 42 })
  id: number;

  @ApiProperty({ example: 'Wedding Lotte & Pieter' })
  title: string;
}

export class CostResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: '2026-11-03' })
  date: string;

  @ApiProperty({ example: 'Huur lens 70-200' })
  description: string;

  @ApiProperty({ enum: COST_CATEGORIES })
  category: CostCategory;

  @ApiProperty({ example: 85.5 })
  amount: number;

  @ApiProperty({ nullable: true, type: CostCommissionDto })
  commission: CostCommissionDto | null;
}

export class CostListResponseDto {
  @ApiProperty({ type: [CostResponseDto] })
  items: CostResponseDto[];
}

export class CreateCostRequestDto {
  @ApiProperty({ example: '2026-11-03' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;

  @ApiProperty({ example: 'Huur lens 70-200' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  description: string;

  @ApiProperty({ enum: COST_CATEGORIES })
  @IsIn(COST_CATEGORIES)
  category: CostCategory;

  @ApiProperty({ example: 85.5 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  amount: number;

  @ApiProperty({ required: false, nullable: true, example: 42 })
  @IsOptional()
  @IsInt()
  commissionId?: number | null;
}

export class UpdateCostRequestDto extends CreateCostRequestDto {}
