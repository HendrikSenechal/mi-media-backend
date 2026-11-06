import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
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
  'goods',
  'small_purchases',
  'equipment',
  'equipment_rental',
  'software',
  'subcontracting',
  'travel',
  'car',
  'restaurant',
  'phone_internet',
  'office',
  'marketing',
  'training',
  'insurance',
  'bank',
  'other',
];
export const VAT_RATES = [0, 6, 12, 21];

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

export class CostRefDto {
  @ApiProperty({ example: 42 })
  id: number;

  @ApiProperty({ example: 'Kamera Express' })
  name: string;
}

export class CostReceiptDto {
  @ApiProperty({ example: 12 })
  id: number;

  @ApiProperty({ description: 'Where the file can be opened' })
  url: string;

  @ApiProperty({ example: 'factuur-kamera-express.pdf' })
  name: string;

  @ApiProperty({ example: 'application/pdf' })
  contentType: string;
}

export class CostResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: '2026-11-03', description: "The document's date" })
  date: string;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Booked on another day than the document date',
  })
  bookingDate: string | null;

  @ApiProperty({
    description: "In a closed quarter: it can't be changed or removed",
  })
  locked: boolean;

  @ApiProperty({ nullable: true, type: String, example: '2026-12-03' })
  dueDate: string | null;

  @ApiProperty({ nullable: true, type: String, example: 'PSAJB25073383' })
  reference: string | null;

  @ApiProperty({ nullable: true, type: String, example: 'Huur lens 70-200' })
  description: string | null;

  @ApiProperty({ example: true })
  validVatInvoice: boolean;

  @ApiProperty({ enum: COST_CATEGORIES })
  category: CostCategory;

  @ApiProperty({ example: 100 })
  professionalUse: number;

  @ApiProperty({ example: 100 })
  vatDeduction: number;

  @ApiProperty({ example: 123.14, description: 'As on the document' })
  amount: number;

  @ApiProperty({ example: false })
  amountIncludesVat: boolean;

  @ApiProperty({ enum: VAT_RATES, example: 21 })
  vatRate: number;

  @ApiProperty({ example: 123.14 })
  amountExclVat: number;

  @ApiProperty({ example: 25.86 })
  vat: number;

  @ApiProperty({ example: 149 })
  amountInclVat: number;

  @ApiProperty({ example: 25.86 })
  deductibleVat: number;

  @ApiProperty({
    example: 123.14,
    description: "What counts as the work's cost",
  })
  businessCost: number;

  @ApiProperty({ nullable: true, type: CostRefDto })
  supplier: CostRefDto | null;

  @ApiProperty({ nullable: true, type: CostRefDto })
  commission: CostRefDto | null;

  @ApiProperty({ nullable: true, type: String })
  remarks: string | null;

  @ApiProperty({ nullable: true, type: CostReceiptDto })
  receipt: CostReceiptDto | null;
}

export class CostListResponseDto {
  @ApiProperty({ type: [CostResponseDto] })
  items: CostResponseDto[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class CreateCostRequestDto {
  @ApiProperty({ example: '2026-11-03' })
  @Matches(DAY)
  date: string;

  @ApiProperty({ required: false, nullable: true, type: String })
  @IsOptional()
  @Matches(DAY)
  bookingDate?: string | null;

  @ApiProperty({ required: false, nullable: true, type: String })
  @IsOptional()
  @Matches(DAY)
  dueDate?: string | null;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string | null;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string | null;

  @ApiProperty({ example: true })
  @IsBoolean()
  validVatInvoice: boolean;

  @ApiProperty({ enum: COST_CATEGORIES })
  @IsIn(COST_CATEGORIES)
  category: CostCategory;

  @ApiProperty({ example: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  professionalUse: number;

  @ApiProperty({ example: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  vatDeduction: number;

  @ApiProperty({ example: 123.14 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999)
  amount: number;

  @ApiProperty({ example: false })
  @IsBoolean()
  amountIncludesVat: boolean;

  @ApiProperty({ enum: VAT_RATES })
  @IsIn(VAT_RATES)
  vatRate: number;

  @ApiProperty({ required: false, nullable: true, example: 3 })
  @IsOptional()
  @IsInt()
  supplierId?: number | null;

  @ApiProperty({ required: false, nullable: true, example: 42 })
  @IsOptional()
  @IsInt()
  commissionId?: number | null;

  @ApiProperty({ required: false, nullable: true, type: String })
  @Transform(trimmed)
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  remarks?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 12,
    description: 'A receipt uploaded with POST /costs/receipts',
  })
  @IsOptional()
  @IsInt()
  receiptMediaId?: number | null;
}

export class UpdateCostRequestDto extends CreateCostRequestDto {}
