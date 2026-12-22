import { ApiProperty, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateLocationDto {
  @ApiProperty({ example: 'Kasteel van Laarne' })
  @IsString()
  @Length(1, 255)
  name: string;

  @ApiProperty({ required: false, nullable: true, example: 'Eekhoekstraat' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  street?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '7' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  houseNumber?: string | null;

  @ApiProperty({ required: false, nullable: true, example: '9270' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  @ApiProperty({ required: false, nullable: true, example: 'Laarne' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  city?: string | null;

  @ApiProperty({ required: false, example: 'BE' })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  country?: string;

  @ApiProperty({ required: false, nullable: true, example: 51.03 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ApiProperty({ required: false, nullable: true, example: 3.85 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 'ChIJN1t_tDeuEmsRUsoyG83frY4',
    description:
      'The Google Maps place it was picked from; creating one that is saved already returns that location',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  googlePlaceId?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    example: 'Parking achter het kasteel',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateLocationDto extends PartialType(CreateLocationDto) {}

export class LocationResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty({ nullable: true, type: String })
  street: string | null;

  @ApiProperty({ nullable: true, type: String })
  houseNumber: string | null;

  @ApiProperty({ nullable: true, type: String })
  postalCode: string | null;

  @ApiProperty({ nullable: true, type: String })
  city: string | null;

  @ApiProperty()
  country: string;

  @ApiProperty({ nullable: true, type: Number })
  latitude: number | null;

  @ApiProperty({ nullable: true, type: Number })
  longitude: number | null;

  @ApiProperty({ nullable: true, type: String })
  googlePlaceId: string | null;

  @ApiProperty({ nullable: true, type: String })
  notes: string | null;

  @ApiProperty()
  isActive: boolean;
}

export class LocationListResponseDto {
  @ApiProperty({ type: [LocationResponseDto] })
  items: LocationResponseDto[];
}
