import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { FiscalService } from './fiscal.service';
import { FiscalYearListDto } from './fiscal.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';

@ApiTags('Fiscal years')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('fiscal-years')
export class FiscalController {
  constructor(private readonly fiscalService: FiscalService) {}

  @ApiResponse({
    status: 200,
    description: 'The fiscal years, newest first, with their quarters',
    type: FiscalYearListDto,
  })
  @Get()
  async getAll(): Promise<FiscalYearListDto> {
    return { items: await this.fiscalService.overview() };
  }

  @ApiResponse({ status: 204, description: 'Closed' })
  @ApiResponse({
    status: 400,
    description: 'Not over yet, or an earlier quarter is still open',
  })
  @Roles(Role.ADMINISTRATOR)
  @Post(':year/quarters/:quarter/close')
  @HttpCode(HttpStatus.NO_CONTENT)
  async close(
    @Param('year', ParseIntPipe) year: number,
    @Param('quarter', ParseIntPipe) quarter: number,
    @CurrentUser() current: Session,
  ): Promise<void> {
    await this.fiscalService.close({ year, quarter }, current.id);
  }

  @ApiResponse({ status: 204, description: 'Open again' })
  @ApiResponse({
    status: 400,
    description: 'Not the last closed quarter, or its year is closed',
  })
  @Roles(Role.ADMINISTRATOR)
  @Delete(':year/quarters/:quarter/close')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reopen(
    @Param('year', ParseIntPipe) year: number,
    @Param('quarter', ParseIntPipe) quarter: number,
  ): Promise<void> {
    await this.fiscalService.reopen({ year, quarter });
  }
}
