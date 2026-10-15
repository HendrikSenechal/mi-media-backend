import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { MediaResponseDto } from '../media/media.dto';

export class PageImageResponseDto {
  @ApiProperty({ example: 'hero' })
  section: string;

  @ApiProperty({ example: 1 })
  position: number;

  @ApiProperty({ type: MediaResponseDto })
  media: MediaResponseDto;
}

export class PageResponseDto {
  @ApiProperty({ example: 'nightlife' })
  page: string;

  @ApiProperty({
    description: 'Images per section, ordered by position',
    example: { hero: [], intro: [], socials: [] },
  })
  sections: Record<string, PageImageResponseDto[]>;
}

export class SetPageImageRequestDto {
  @ApiProperty({ required: false, example: 'Crowd at a festival stage' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  alt?: string;
}
