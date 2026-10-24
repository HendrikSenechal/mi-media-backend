import { ApiProperty } from '@nestjs/swagger';
import { IsObject } from 'class-validator';

export class PageTextFieldResponseDto {
  @ApiProperty({ example: 'landing.tiles.event.title' })
  key: string;

  @ApiProperty({ example: 'event', description: 'Which part of the page' })
  group: string;

  @ApiProperty({ example: 'title', description: 'Which text of that part' })
  field: string;

  @ApiProperty({ example: false })
  multiline: boolean;

  @ApiProperty({
    example: false,
    description: 'One value for both languages (an e-mail address, a link)',
  })
  shared: boolean;

  @ApiProperty({
    example: false,
    description: 'A section\'s visibility: "hidden" or empty (shown)',
  })
  toggle: boolean;

  @ApiProperty({
    example: 'EVENTS & BEDRIJVEN',
    nullable: true,
    type: String,
    description: 'Edited Dutch text, or null for the default',
  })
  nl: string | null;

  @ApiProperty({
    example: null,
    nullable: true,
    type: String,
    description: 'Edited English text, or null for the default',
  })
  en: string | null;
}

export class PageTextsResponseDto {
  @ApiProperty({ example: 'home' })
  page: string;

  @ApiProperty({ type: [PageTextFieldResponseDto] })
  fields: PageTextFieldResponseDto[];
}

// { [key]: { nl?, en? } } - only what changes; an empty string or null
// goes back to the default text. Validated in the service against the
// page's definitions.
export class UpdatePageTextsRequestDto {
  @ApiProperty({
    example: {
      'landing.tiles.event.title': { nl: 'EVENTS & BEDRIJVEN', en: null },
    },
  })
  @IsObject()
  texts: Record<string, { nl?: string | null; en?: string | null }>;
}
