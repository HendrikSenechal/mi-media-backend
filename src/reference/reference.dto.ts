import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  MaxLength,
} from 'class-validator';
import {
  CONTENT_TYPES,
  type ContentType,
  PLATFORMS,
  type Platform,
} from '../social/social.constants';
import { NICHES, type Niche } from '../context/context.constants';

export class CreateReferencePostDto {
  @ApiProperty({ enum: PLATFORMS, example: 'instagram' })
  @IsIn(PLATFORMS)
  platform: Platform;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 'Aftermovie Club Volta',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string | null;

  @ApiProperty({ example: 'Wat een nacht in Club Volta 🎉 …' })
  @IsString()
  @Length(1, 10000)
  caption: string;

  @ApiProperty({ required: false, nullable: true, enum: CONTENT_TYPES })
  @IsOptional()
  @IsIn(CONTENT_TYPES)
  contentType?: ContentType | null;

  @ApiProperty({ required: false, enum: NICHES, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(NICHES, { each: true })
  niches?: Niche[];

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'] })
  @MaxLength(1000)
  url?: string | null;

  @ApiProperty({
    required: false,
    description: 'Our own post, or another account’s',
  })
  @IsOptional()
  @IsBoolean()
  own?: boolean;

  @ApiProperty({
    required: false,
    nullable: true,
    description: 'What is good about it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @ApiProperty({ required: false, description: 'Given to the AI' })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class UpdateReferencePostDto extends PartialType(
  CreateReferencePostDto,
) {}

export class ReferencePostDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ enum: PLATFORMS })
  platform: Platform;

  @ApiProperty({ nullable: true, type: String })
  title: string | null;

  @ApiProperty()
  caption: string;

  @ApiProperty({ nullable: true, enum: CONTENT_TYPES })
  contentType: ContentType | null;

  @ApiProperty({ enum: NICHES, isArray: true })
  niches: Niche[];

  @ApiProperty({ nullable: true, type: String })
  url: string | null;

  @ApiProperty()
  own: boolean;

  @ApiProperty({ nullable: true, type: String })
  notes: string | null;

  @ApiProperty()
  active: boolean;

  @ApiProperty()
  createdAt: string;
}

export class ReferencePostListDto {
  @ApiProperty({ type: [ReferencePostDto] })
  items: ReferencePostDto[];

  @ApiProperty()
  total: number;
}

export class ReferenceCountDto {
  @ApiProperty({ enum: PLATFORMS })
  platform: Platform;

  @ApiProperty({ description: 'Given to the AI' })
  active: number;

  @ApiProperty()
  total: number;
}

export class ReferenceCountListDto {
  @ApiProperty({ type: [ReferenceCountDto] })
  items: ReferenceCountDto[];
}
