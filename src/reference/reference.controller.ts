import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ReferenceService } from './reference.service';
import {
  CreateReferencePostDto,
  ReferenceCountListDto,
  ReferencePostDto,
  ReferencePostListDto,
  UpdateReferencePostDto,
} from './reference.dto';
import { PLATFORMS, type Platform } from '../social/social.constants';
import { Roles } from '../auth/decorators/roles.decorator';
import { AllowPlanner } from '../auth/decorators/planner.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';
import { ApiPageQuery, pageSlice } from '../common/common.dto';

@ApiTags('Social media reference posts')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('reference-posts')
export class ReferenceController {
  constructor(private readonly referenceService: ReferenceService) {}

  @ApiResponse({ status: 200, type: ReferencePostListDto })
  @ApiQuery({ name: 'platform', required: false, enum: PLATFORMS })
  @ApiQuery({
    name: 'active',
    required: false,
    description: 'true: only those given to the AI',
  })
  @ApiQuery({ name: 'search', required: false })
  @ApiPageQuery()
  @AllowPlanner()
  @Get()
  getAll(
    @Query('platform') platform?: string,
    @Query('active') active?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<ReferencePostListDto> {
    return this.referenceService.getAll({
      platform: PLATFORMS.includes(platform as Platform)
        ? (platform as Platform)
        : undefined,
      active: active === 'true',
      search,
      slice: pageSlice(page, limit),
    });
  }

  @ApiResponse({ status: 200, type: ReferenceCountListDto })
  @Get('counts')
  async counts(): Promise<ReferenceCountListDto> {
    return { items: await this.referenceService.counts() };
  }

  @ApiResponse({ status: 200, type: ReferencePostDto })
  @Get(':id')
  getById(@Param('id', ParseIntPipe) id: number): Promise<ReferencePostDto> {
    return this.referenceService.getById(id);
  }

  @ApiResponse({ status: 201, type: ReferencePostDto })
  @Post()
  create(
    @Body() dto: CreateReferencePostDto,
    @CurrentUser() current: Session,
  ): Promise<ReferencePostDto> {
    return this.referenceService.create(dto, current.id);
  }

  @ApiResponse({ status: 200, type: ReferencePostDto })
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateReferencePostDto,
  ): Promise<ReferencePostDto> {
    return this.referenceService.update(id, dto);
  }

  @ApiResponse({ status: 204 })
  @HttpCode(204)
  @Delete(':id')
  delete(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.referenceService.delete(id);
  }
}
