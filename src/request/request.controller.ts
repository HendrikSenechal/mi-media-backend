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
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { type Request } from 'express';
import { RequestService } from './request.service';
import {
  CreateRequestDto,
  REQUEST_STATUSES,
  RequestCountResponseDto,
  RequestFormPrefillDto,
  RequestListResponseDto,
  RequestResponseDto,
  RequestStatus,
  UpdateRequestDto,
} from './request.dto';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';
import { ApiPageQuery, pageSlice } from '../common/common.dto';

// The visitor's address for the rate limit; never stored. Behind the
// hosting's proxy it's the last X-Forwarded-For entry (the one the proxy
// adds itself: earlier entries are whatever the visitor sent, so faking them
// can't dodge the limit).
const visitorOf = (req: Request) =>
  String(req.headers['x-forwarded-for'] ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .at(-1) ||
  req.socket.remoteAddress ||
  'unknown';

@ApiTags('Requests')
@ApiBearerAuth()
@Controller('requests')
export class RequestController {
  constructor(private readonly requestService: RequestService) {}

  @ApiResponse({ status: 204, description: 'Request received' })
  @ApiResponse({ status: 400, description: 'Missing or invalid fields' })
  @ApiResponse({
    status: 429,
    description: 'Too many requests from this visitor',
  })
  @Public()
  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  async create(
    @Body() dto: CreateRequestDto,
    @Req() req: Request,
  ): Promise<void> {
    // The spam trap was filled in: answer as if it worked, store nothing
    if (dto.website?.trim()) return;
    await this.requestService.create(dto, visitorOf(req));
  }

  @ApiResponse({ status: 200, type: RequestFormPrefillDto })
  @ApiResponse({ status: 404, description: 'Unknown or withdrawn link' })
  @Public()
  @Get('form/:token')
  prefill(@Param('token') token: string): Promise<RequestFormPrefillDto> {
    return this.requestService.prefill(token);
  }

  @ApiResponse({ status: 200, type: RequestListResponseDto })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: [...REQUEST_STATUSES, 'all'],
  })
  @ApiQuery({ name: 'clientId', required: false, type: Number })
  @ApiQuery({ name: 'unlinked', required: false, example: 'true' })
  @ApiQuery({ name: 'search', required: false })
  @ApiPageQuery()
  @Get()
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  async getAll(
    @Query('status') status?: string,
    @Query('clientId') clientId?: string,
    @Query('unlinked') unlinked?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<RequestListResponseDto> {
    return this.requestService.getAll({
      status: [...REQUEST_STATUSES, 'all'].includes(status ?? '')
        ? (status as RequestStatus | 'all')
        : 'all',
      clientId:
        clientId && /^\d+$/.test(clientId) ? Number(clientId) : undefined,
      unlinked: unlinked === 'true',
      search,
      slice: pageSlice(page, limit),
    });
  }

  // Declared before GET :id, so "count" isn't parsed as an id
  @ApiResponse({ status: 200, type: RequestCountResponseDto })
  @Get('count')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  async count(): Promise<RequestCountResponseDto> {
    return { new: await this.requestService.countNew() };
  }

  @ApiResponse({ status: 200, type: RequestResponseDto })
  @ApiResponse({ status: 404, description: 'Request not found' })
  @Get(':id')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  getById(@Param('id', ParseIntPipe) id: number): Promise<RequestResponseDto> {
    return this.requestService.getById(id);
  }

  @ApiResponse({
    status: 200,
    description: 'Mark as handled or new, link to a client or unlink',
    type: RequestResponseDto,
  })
  @Patch(':id')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateRequestDto,
  ): Promise<RequestResponseDto> {
    return this.requestService.update(id, dto);
  }

  @ApiResponse({ status: 204, description: 'Request deleted' })
  @Delete(':id')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.requestService.remove(id);
  }
}
