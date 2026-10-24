import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';

export class ChecklistItemResponseDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Batterijen opladen' })
  name: string;

  @ApiProperty({ example: false })
  checked: boolean;

  @ApiProperty({ example: '2026-10-16 10:12:00' })
  createdAt: string;
}

export class CreateChecklistItemRequestDto {
  @ApiProperty({ example: 'Batterijen opladen' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;
}

export class UpdateChecklistItemRequestDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  checked: boolean;
}
