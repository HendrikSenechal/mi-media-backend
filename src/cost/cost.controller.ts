import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CostService } from './cost.service';
import {
  CostListResponseDto,
  CostResponseDto,
  CreateCostRequestDto,
  UpdateCostRequestDto,
} from './cost.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';

@ApiTags('Costs')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('costs')
export class CostController {
  constructor(private readonly costService: CostService) {}

  @ApiResponse({
    status: 200,
    description: "A year's costs, newest first",
    type: CostListResponseDto,
  })
  @ApiQuery({
    name: 'year',
    required: false,
    example: 2026,
    description: 'This year when left out',
  })
  @Get()
  async getAll(@Query('year') year?: string): Promise<CostListResponseDto> {
    const which =
      year && /^\d{4}$/.test(year) ? Number(year) : new Date().getFullYear();
    return { items: await this.costService.getAll(which) };
  }

  @ApiResponse({
    status: 201,
    description: 'A new cost',
    type: CostResponseDto,
  })
  @Post()
  async create(
    @Body() dto: CreateCostRequestDto,
    @CurrentUser() current: Session,
  ): Promise<CostResponseDto> {
    return this.costService.create(dto, current.id);
  }

  @ApiResponse({
    status: 200,
    description: 'The changed cost',
    type: CostResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Cost not found' })
  @Patch(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCostRequestDto,
  ): Promise<CostResponseDto> {
    return this.costService.update(id, dto);
  }

  @ApiResponse({ status: 204, description: 'Delete a cost' })
  @ApiResponse({ status: 404, description: 'Cost not found' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.costService.remove(id);
  }
}
