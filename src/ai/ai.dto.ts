import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { type AltLanguage } from './alt-text.keywords';
import {
  MAX_EXAMPLES,
  MAX_EXAMPLE_LENGTH,
  MAX_NOTES_LENGTH,
} from './alt-text.style';

export const LANGUAGES: AltLanguage[] = ['nl', 'en'];

export class GenerateAltTextRequestDto {
  @ApiProperty({ example: 42, description: 'The photo (media id)' })
  @IsInt()
  mediaId: number;

  @ApiProperty({ example: 'nl', enum: LANGUAGES })
  @IsIn(LANGUAGES)
  language: AltLanguage;

  @ApiProperty({
    example: 'Lotte en Pieter, Kasteel van Laarne, foto Mirco Buyls',
    required: false,
    description:
      "What's in the field now: notes (names, place, photographer) or a draft to improve",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({
    required: false,
    description: "The other language's alt text, as extra context",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  otherText?: string;
}

export class TranslateAltTextRequestDto {
  @ApiProperty({
    example: 'en',
    enum: LANGUAGES,
    description: 'Translate into',
  })
  @IsIn(LANGUAGES)
  language: AltLanguage;

  @ApiProperty({ example: 'Trouwfotograaf Gent: jawoord van Lotte en Pieter' })
  @IsString()
  @MaxLength(500)
  text: string;
}

export class AltTextResponseDto {
  @ApiProperty({
    example:
      'Lotte en Pieter zeggen ja in Kasteel van Laarne, door Mirco Buyls',
  })
  text: string;
}

export class UpdateAltStyleRequestDto {
  @ApiProperty({
    example: 'Zakelijk en helder Nederlands. Geen superlatieven.',
    description: 'Style notes, a few lines',
  })
  @IsString()
  @MaxLength(MAX_NOTES_LENGTH)
  notes: string;

  @ApiProperty({
    type: [String],
    example: [
      'Sprekers en deelnemers in gesprek tijdens een bedrijfsevent in Gent.',
    ],
    description: 'Alt texts in this style, for the helper to imitate',
  })
  @IsArray()
  @ArrayMaxSize(MAX_EXAMPLES)
  @IsString({ each: true })
  @MaxLength(MAX_EXAMPLE_LENGTH, { each: true })
  examples: string[];
}

export class AltStyleResponseDto extends UpdateAltStyleRequestDto {
  @ApiProperty({
    description: 'True while nothing is saved: the built-in style',
  })
  isDefault: boolean;
}

export class AltStylesResponseDto {
  @ApiProperty({ type: AltStyleResponseDto })
  nl: AltStyleResponseDto;

  @ApiProperty({ type: AltStyleResponseDto })
  en: AltStyleResponseDto;
}
