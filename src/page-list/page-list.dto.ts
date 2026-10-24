import { ApiProperty } from '@nestjs/swagger';
import { IsArray } from 'class-validator';

export class PageListItemDto {
  @ApiProperty({
    example: 'k3f9x2',
    description: 'Stays the same while the item exists (letters, digits, -)',
  })
  id: string;

  @ApiProperty({
    example: 6,
    nullable: true,
    type: Number,
    required: false,
    description:
      "The item's photo slot (position in the list's photo section), for lists with photos",
  })
  photo?: number | null;

  @ApiProperty({ example: { name: 'Noah Bianchi', role: 'Videograaf' } })
  nl: Record<string, string>;

  @ApiProperty({ example: { name: 'Noah Bianchi', role: 'Videographer' } })
  en: Record<string, string>;
}

export class PageListFieldDto {
  @ApiProperty({ example: 'question' })
  field: string;

  @ApiProperty({ example: false })
  multiline: boolean;
}

export class PageListResponseDto {
  @ApiProperty({ example: 'faq' })
  list: string;

  @ApiProperty({ type: [PageListFieldDto] })
  fields: PageListFieldDto[];

  @ApiProperty({ example: 30 })
  max: number;

  @ApiProperty({ example: null, nullable: true, type: String })
  photoSection: string | null;

  @ApiProperty({
    type: [PageListItemDto],
    nullable: true,
    description: 'The saved items, or null when the list was never saved',
  })
  items: PageListItemDto[] | null;
}

export class PageListsResponseDto {
  @ApiProperty({ example: 'about' })
  page: string;

  @ApiProperty({ type: [PageListResponseDto] })
  lists: PageListResponseDto[];
}

// All items of the list, in order: it replaces the saved list. Validated in
// the service against the list's definition.
export class UpdatePageListRequestDto {
  @ApiProperty({ type: [PageListItemDto] })
  @IsArray()
  items: PageListItemDto[];
}
