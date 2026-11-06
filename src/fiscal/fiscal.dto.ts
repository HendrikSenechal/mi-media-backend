import { ApiProperty } from '@nestjs/swagger';

export class FiscalQuarterDto {
  @ApiProperty({ example: 3 })
  quarter: number;

  @ApiProperty({
    example: 8400,
    description:
      'The prices of the assignments in confirmed or finished commissions that end in it',
  })
  revenue: number;

  @ApiProperty({
    example: 1900,
    description: 'What its costs come to for the work, by booking day',
  })
  costs: number;

  @ApiProperty({
    example: 310,
    description: 'The VAT on its costs that comes back',
  })
  deductibleVat: number;

  @ApiProperty({ description: 'Nothing booked in it can change any more' })
  closed: boolean;

  @ApiProperty({ type: String, nullable: true, example: '2026-10-08 09:12:00' })
  closedAt: string | null;

  @ApiProperty({ type: String, nullable: true, example: 'Hendrik Senechal' })
  closedBy: string | null;

  @ApiProperty({ description: "It's over and next in line to close" })
  canClose: boolean;

  @ApiProperty({
    description: "It's the last closed one, and didn't close its year",
  })
  canReopen: boolean;
}

export class FiscalYearDto {
  @ApiProperty({ example: 2026 })
  year: number;

  @ApiProperty({ description: 'Its fourth quarter is closed' })
  closed: boolean;

  @ApiProperty({ type: [FiscalQuarterDto] })
  quarters: FiscalQuarterDto[];
}

export class FiscalYearListDto {
  @ApiProperty({ type: [FiscalYearDto], description: 'Newest first' })
  items: FiscalYearDto[];
}
