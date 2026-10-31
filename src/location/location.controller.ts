import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { LocationService } from './location.service';
import {
  CreateLocationDto,
  LocationListResponseDto,
  LocationResponseDto,
  UpdateLocationDto,
} from './location.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';

@ApiTags('Locations')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('locations')
export class LocationController {
  constructor(private readonly locationService: LocationService) {}

  @ApiResponse({ status: 200, type: LocationListResponseDto })
  @ApiQuery({ name: 'search', required: false, example: 'laarne' })
  @ApiQuery({
    name: 'all',
    required: false,
    example: 'true',
    description: 'Also inactive ones',
  })
  @Get()
  async getAll(
    @Query('search') search?: string,
    @Query('all') all?: string,
  ): Promise<LocationListResponseDto> {
    return { items: await this.locationService.getAll(search, all === 'true') };
  }

  @ApiResponse({ status: 200, type: LocationResponseDto })
  @Get(':id')
  getById(@Param('id', ParseIntPipe) id: number): Promise<LocationResponseDto> {
    return this.locationService.getById(id);
  }

  @ApiResponse({ status: 201, type: LocationResponseDto })
  @Post()
  create(@Body() dto: CreateLocationDto): Promise<LocationResponseDto> {
    return this.locationService.create(dto);
  }

  @ApiResponse({ status: 200, type: LocationResponseDto })
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLocationDto,
  ): Promise<LocationResponseDto> {
    return this.locationService.update(id, dto);
  }
}
