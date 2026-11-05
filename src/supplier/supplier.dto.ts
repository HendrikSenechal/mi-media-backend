import { ApiProperty } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { type CostCategory, type SupplierType } from '../drizzle/schema';
import { COST_CATEGORIES } from '../cost/cost.dto';

export const SUPPLIER_TYPES: SupplierType[] = [
  'be_company',
  'foreign_company',
  'private',
];

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

export class SupplierResponseDto {
  @ApiProperty({ example: 3 })
  id: number;

  @ApiProperty({ enum: SUPPLIER_TYPES })
  type: SupplierType;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '0836919265',
    description: 'Belgian: 10 digits; foreign: the VAT number',
  })
  enterpriseNumber: string | null;

  @ApiProperty({ example: 'Kamera Express Belgium' })
  name: string;

  @ApiProperty({ nullable: true, type: String })
  email: string | null;

  @ApiProperty({ nullable: true, type: String, example: '+3225882577' })
  telephone: string | null;

  @ApiProperty({ nullable: true, type: String })
  street: string | null;

  @ApiProperty({ nullable: true, type: String })
  houseNumber: string | null;

  @ApiProperty({ nullable: true, type: String })
  box: string | null;

  @ApiProperty({ nullable: true, type: String })
  postalCode: string | null;

  @ApiProperty({ nullable: true, type: String })
  city: string | null;

  @ApiProperty({ example: 'BE' })
  country: string;

  @ApiProperty({ nullable: true, enum: COST_CATEGORIES })
  defaultCategory: CostCategory | null;

  @ApiProperty({ example: 100 })
  defaultProfessionalUse: number;

  @ApiProperty({ example: 100 })
  defaultVatDeduction: number;

  @ApiProperty({ nullable: true, type: String })
  remarks: string | null;

  @ApiProperty({ example: 4, description: 'Its costs, all years' })
  costCount: number;
}

export class SupplierListResponseDto {
  @ApiProperty({ type: [SupplierResponseDto] })
  items: SupplierResponseDto[];
}

export class CreateSupplierRequestDto {
  @ApiProperty({ enum: SUPPLIER_TYPES })
  @IsIn(SUPPLIER_TYPES)
  type: SupplierType;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(30)
  enterpriseNumber?: string | null;

  @ApiProperty({ example: 'Kamera Express Belgium' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string | null;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(50)
  telephone?: string | null;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(255)
  street?: string | null;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  houseNumber?: string | null;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  box?: string | null;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(255)
  city?: string | null;

  @ApiProperty({ required: false, example: 'BE' })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  country?: string;

  @ApiProperty({ required: false, nullable: true, enum: COST_CATEGORIES })
  @IsOptional()
  @IsIn(COST_CATEGORIES)
  defaultCategory?: CostCategory | null;

  @ApiProperty({ example: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  defaultProfessionalUse: number;

  @ApiProperty({ example: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  defaultVatDeduction: number;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  remarks?: string | null;
}

export class UpdateSupplierRequestDto extends CreateSupplierRequestDto {}
