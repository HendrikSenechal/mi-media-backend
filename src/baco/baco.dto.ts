import { ApiProperty } from '@nestjs/swagger';

export class BacoClickDto {
  @ApiProperty({ example: 12 })
  id: number;

  @ApiProperty({ example: '2026-11-02 21:14:03', description: 'UTC' })
  clickedAt: string;

  @ApiProperty({ nullable: true, type: String, example: 'Hendrik Senechal' })
  clickedBy: string | null;
}

export class BacoCountResponseDto {
  @ApiProperty({ example: 42, description: 'Every Baco so far' })
  total: number;

  @ApiProperty({
    type: [BacoClickDto],
    description: 'The latest, newest first',
  })
  recent: BacoClickDto[];
}
