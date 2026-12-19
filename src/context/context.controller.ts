import {
  BadRequestException,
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
import {
  ApiBearerAuth,
  ApiHeader,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ContextService } from './context.service';
import {
  CalendarListDto,
  ContextItemDto,
  ContextItemListDto,
  CreateContextItemDto,
  PlanningContextDto,
  SourceStatusListDto,
  UpdateContextItemDto,
} from './context.dto';
import {
  AGENT_SOURCES,
  type AgentSource,
  SOURCES,
  type ContextSource,
} from './context.constants';
import { Roles } from '../auth/decorators/roles.decorator';
import { AllowPlanner } from '../auth/decorators/planner.decorator';
import { Role } from '../common/enums';
import { ApiPageQuery, pageSlice } from '../common/common.dto';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SHOW = ['current', 'dismissed', 'all'] as const;

@ApiTags('Social media context')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('context')
export class ContextController {
  constructor(private readonly contextService: ContextService) {}

  @ApiResponse({ status: 200, type: ContextItemListDto })
  @ApiQuery({ name: 'source', enum: SOURCES })
  @ApiQuery({ name: 'show', required: false, enum: SHOW })
  @ApiQuery({ name: 'minRelevance', required: false, example: 40 })
  @ApiQuery({ name: 'search', required: false })
  @ApiPageQuery()
  @AllowPlanner()
  @Get('items')
  getAll(
    @Query('source') source?: string,
    @Query('show') show?: string,
    @Query('minRelevance') minRelevance?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<ContextItemListDto> {
    if (!SOURCES.includes(source as ContextSource)) {
      throw new BadRequestException(`source is one of ${SOURCES.join(', ')}`);
    }
    return this.contextService.getAll({
      source: source as ContextSource,
      show: SHOW.includes(show as (typeof SHOW)[number])
        ? (show as (typeof SHOW)[number])
        : 'current',
      minRelevance: Number(minRelevance) || undefined,
      search,
      slice: pageSlice(page, limit),
    });
  }

  @ApiResponse({ status: 200, type: ContextItemDto })
  @Get('items/:id')
  getById(@Param('id', ParseIntPipe) id: number): Promise<ContextItemDto> {
    return this.contextService.getById(id);
  }

  @ApiResponse({ status: 201, type: ContextItemDto })
  @Post('items')
  create(@Body() dto: CreateContextItemDto): Promise<ContextItemDto> {
    return this.contextService.create(dto);
  }

  @ApiResponse({ status: 200, type: ContextItemDto })
  @Patch('items/:id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateContextItemDto,
  ): Promise<ContextItemDto> {
    return this.contextService.update(id, dto);
  }

  @ApiResponse({ status: 204 })
  @HttpCode(204)
  @Delete('items/:id')
  delete(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.contextService.delete(id);
  }

  @ApiResponse({
    status: 200,
    description: 'The fixed calendar and your own dated items, from today on',
    type: CalendarListDto,
  })
  @ApiQuery({ name: 'days', required: false, example: 365 })
  @AllowPlanner()
  @Get('calendar')
  async calendar(@Query('days') days?: string): Promise<CalendarListDto> {
    const count = Math.min(730, Math.max(1, Number(days) || 365));
    return { items: await this.contextService.calendar(count) };
  }

  @ApiResponse({
    status: 200,
    description: "Each agent's last run and when it looks next",
    type: SourceStatusListDto,
  })
  @Get('runs')
  async runs(): Promise<SourceStatusListDto> {
    return { items: await this.contextService.statuses() };
  }

  @ApiResponse({ status: 202, description: 'The agent started looking' })
  @ApiResponse({ status: 409, description: 'Already looking, or no AI set up' })
  @HttpCode(202)
  @Post('runs/:source')
  start(@Param('source') source: string): void {
    if (!AGENT_SOURCES.includes(source as AgentSource)) {
      throw new BadRequestException(
        `source is one of ${AGENT_SOURCES.join(', ')}`,
      );
    }
    this.contextService.start(source as AgentSource);
  }

  @ApiResponse({
    status: 200,
    description: 'Everything the planner gets for these days',
    type: PlanningContextDto,
  })
  @ApiQuery({ name: 'from', example: '2027-06-01' })
  @ApiQuery({ name: 'to', example: '2027-06-30' })
  @ApiHeader({
    name: 'X-Api-Key',
    required: false,
    description: 'The planner key (PLANNER_API_KEY), instead of a sign-in',
  })
  @AllowPlanner()
  @Get('planning')
  planning(
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<PlanningContextDto> {
    if (!from || !to || !DAY.test(from) || !DAY.test(to) || to < from) {
      throw new BadRequestException('from and to are days, from first');
    }
    return this.contextService.planning(from, to);
  }
}
