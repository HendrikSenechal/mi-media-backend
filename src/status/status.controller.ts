import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { StatusService } from './status.service';
import { StatusResponseDto } from './status.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';

@ApiTags('Status')
@ApiBearerAuth()
@Controller('status')
export class StatusController {
  constructor(private readonly statusService: StatusService) {}

  @ApiResponse({
    status: 200,
    description:
      'Database, photo storage and every AI model: working, overloaded, out of free limit... (administrators only; cached for a minute)',
    type: StatusResponseDto,
  })
  @ApiQuery({ name: 'refresh', required: false, example: 'true' })
  @Get()
  @Roles(Role.ADMINISTRATOR)
  get(@Query('refresh') refresh?: string): Promise<StatusResponseDto> {
    return this.statusService.get(refresh === 'true');
  }
}
