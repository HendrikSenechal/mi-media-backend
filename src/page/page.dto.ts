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

export class SectionDefinitionResponseDto {
  @ApiProperty({ example: 'intro' })
  section: string;

  @ApiProperty({ example: 'Intro' })
  label: string;

  @ApiProperty({ example: 2, nullable: true, description: 'null = open list' })
  size: number | null;

  @ApiProperty({ example: 'image', enum: ['image', 'video'] })
  kind: 'image' | 'video';

  @ApiProperty({ example: 'Grote foto, kleine foto', nullable: true })
  description: string | null;
}

export class PageDefinitionResponseDto {
  @ApiProperty({ example: 'nightlife' })
  page: string;

  @ApiProperty({ example: 'Nightlife' })
  label: string;

  @ApiProperty({ type: [SectionDefinitionResponseDto] })
  sections: SectionDefinitionResponseDto[];
}

export class SetPageImageRequestDto {
  @ApiProperty({
    required: false,
    example: 'Publiek voor een festivalpodium',
    description: 'Alt text in Dutch',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  alt?: string;

  @ApiProperty({
    required: false,
    example: 'Crowd at a festival stage',
    description: 'Alt text in English',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  altEn?: string;
}

// Send only what changes; an empty string or null clears the text
export class UpdatePageImageAltRequestDto {
  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    example: 'Publiek voor een festivalpodium',
    description: 'Alt text in Dutch',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  alt?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    example: 'Crowd at a festival stage',
    description: 'Alt text in English',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  altEn?: string | null;
}
