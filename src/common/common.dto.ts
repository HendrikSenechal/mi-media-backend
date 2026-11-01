import { Min, Max, IsInt, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';
import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiQuery } from '@nestjs/swagger';

export class PaginationQuery {
  @ApiProperty({ required: false, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiProperty({ required: false, example: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;
}

export class PaginatedResponseDto<T> {
  items: T[];
  @ApiProperty({
    example: 83,
    description: 'Total number of entries in database',
    format: 'int32',
    type: 'integer',
  })
  total: number;
}

/** A page of a list: how many rows to take and skip. */
export interface PageSlice {
  limit: number;
  offset: number;
}

/**
 * ?page=2&limit=20 as the rows to take; null without a page, for callers
 * that want the whole list.
 */
export function pageSlice(page?: string, limit?: string): PageSlice | null {
  if (!page || !/^\d+$/.test(page)) return null;
  const size =
    limit && /^\d+$/.test(limit)
      ? Math.min(100, Math.max(1, Number(limit)))
      : 20;
  return { limit: size, offset: (Math.max(1, Number(page)) - 1) * size };
}

/** The page and limit query parameters in the API docs. */
export const ApiPageQuery = () =>
  applyDecorators(
    ApiQuery({
      name: 'page',
      required: false,
      example: 1,
      description: 'Without it: the whole list',
    }),
    ApiQuery({ name: 'limit', required: false, example: 20 }),
  );
