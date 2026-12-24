import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { type Request } from 'express';
import { RequestService } from './request.service';
import {
  CreateRequestDto,
  RequestFormPrefillDto,
  RequestResponseDto,
} from './request.dto';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';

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

  @ApiResponse({
    status: 204,
    description: 'Request received: it is a commission now',
  })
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

  @ApiResponse({ status: 200, type: RequestResponseDto })
  @ApiResponse({ status: 404, description: 'Request not found' })
  @Get(':id')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  getById(@Param('id', ParseIntPipe) id: number): Promise<RequestResponseDto> {
    return this.requestService.getById(id);
  }
}
