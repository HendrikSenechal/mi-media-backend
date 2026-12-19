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
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SocialService } from './social.service';
import {
  CreateSocialPostDto,
  ReplaceSuggestionsDto,
  ReplaceSuggestionsResultDto,
  SocialPostListResponseDto,
  SocialPostResponseDto,
  UpdateSocialPostDto,
} from './social.dto';
import {
  CONTENT_TYPES,
  type ContentType,
  PLATFORMS,
  type Platform,
  POST_STATUSES,
  type PostStatus,
  WHEN,
  type When,
} from './social.constants';
import { Roles } from '../auth/decorators/roles.decorator';
import { AllowPlanner } from '../auth/decorators/planner.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';
import { ApiPageQuery, pageSlice } from '../common/common.dto';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// A query value when it's one of `options`, else nothing
const oneOf = <T extends string>(options: readonly T[], value?: string) =>
  options.includes(value as T) ? (value as T) : undefined;

@ApiTags('Social media')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('social-posts')
export class SocialController {
  constructor(private readonly socialService: SocialService) {}

  @ApiResponse({
    status: 200,
    description:
      'Planned posts: upcoming ones by default, or those on the days from–to (the calendar)',
    type: SocialPostListResponseDto,
  })
  @ApiQuery({ name: 'from', required: false, example: '2027-06-01' })
  @ApiQuery({ name: 'to', required: false, example: '2027-06-30' })
  @ApiQuery({ name: 'status', required: false, enum: POST_STATUSES })
  @ApiQuery({ name: 'platform', required: false, enum: PLATFORMS })
  @ApiQuery({ name: 'type', required: false, enum: CONTENT_TYPES })
  @ApiQuery({ name: 'when', required: false, enum: WHEN })
  @ApiQuery({ name: 'search', required: false, example: 'volta' })
  @ApiPageQuery()
  @AllowPlanner()
  @Get()
  getAll(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('status') status?: string,
    @Query('platform') platform?: string,
    @Query('type') type?: string,
    @Query('when') when?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<SocialPostListResponseDto> {
    if (
      (from || to) &&
      (!from || !to || !DAY.test(from) || !DAY.test(to) || to < from)
    ) {
      throw new BadRequestException('from and to are days, from first');
    }
    return this.socialService.getAll({
      from,
      to,
      status: oneOf<PostStatus>(POST_STATUSES, status),
      platform: oneOf<Platform>(PLATFORMS, platform),
      contentType: oneOf<ContentType>(CONTENT_TYPES, type),
      when: oneOf<When>(WHEN, when),
      search,
      slice: pageSlice(page, limit),
    });
  }

  @ApiResponse({ status: 200, type: SocialPostResponseDto })
  @ApiResponse({
    status: 200,
    description:
      "The content planner's suggestions for these days: they replace its earlier ones there that nobody touched",
    type: ReplaceSuggestionsResultDto,
  })
  @ApiHeader({
    name: 'X-Api-Key',
    required: false,
    description: 'The planner key (PLANNER_API_KEY), instead of a sign-in',
  })
  @AllowPlanner()
  @Put('suggestions')
  replaceSuggestions(
    @Body() dto: ReplaceSuggestionsDto,
  ): Promise<ReplaceSuggestionsResultDto> {
    return this.socialService.replaceSuggestions(dto);
  }

  @ApiResponse({ status: 404, description: 'No such post' })
  @AllowPlanner()
  @Get(':id')
  getById(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<SocialPostResponseDto> {
    return this.socialService.getById(id);
  }

  @ApiResponse({ status: 201, type: SocialPostResponseDto })
  @Post()
  create(
    @Body() dto: CreateSocialPostDto,
    @CurrentUser() current: Session,
  ): Promise<SocialPostResponseDto> {
    return this.socialService.create(dto, current.id);
  }

  @ApiResponse({ status: 200, type: SocialPostResponseDto })
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSocialPostDto,
  ): Promise<SocialPostResponseDto> {
    return this.socialService.update(id, dto);
  }

  @ApiResponse({ status: 204 })
  @HttpCode(204)
  @Delete(':id')
  delete(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.socialService.delete(id);
  }
}
