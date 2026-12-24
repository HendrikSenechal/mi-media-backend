import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';
import {
  CalendarDayListDto,
  SaveFixedDayDto,
  SaveOwnDayDto,
} from './calendar.dto';
import { CalendarService } from './calendar.service';

@ApiTags('Calendar days')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER)
@Controller('calendar-days')
export class CalendarController {
  constructor(private readonly calendar: CalendarService) {}

  @ApiResponse({
    status: 200,
    description: 'Every holiday and special day, on its next date',
    type: CalendarDayListDto,
  })
  @Get()
  async getAll(): Promise<CalendarDayListDto> {
    return { items: await this.calendar.getAll() };
  }

  @ApiResponse({ status: 204, description: 'A fixed day changed or removed' })
  @HttpCode(204)
  @Put('fixed/:key')
  saveFixed(
    @Param('key') key: string,
    @Body() dto: SaveFixedDayDto,
  ): Promise<void> {
    return this.calendar.saveFixed(key, dto);
  }

  @ApiResponse({ status: 204, description: 'A fixed day as it came again' })
  @HttpCode(204)
  @Delete('fixed/:key')
  resetFixed(@Param('key') key: string): Promise<void> {
    return this.calendar.resetFixed(key);
  }

  @ApiResponse({ status: 204, description: 'An own day added' })
  @HttpCode(204)
  @Post()
  create(@Body() dto: SaveOwnDayDto): Promise<void> {
    return this.calendar.create(dto);
  }

  @ApiResponse({ status: 204, description: 'An own day changed' })
  @HttpCode(204)
  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SaveOwnDayDto,
  ): Promise<void> {
    return this.calendar.update(id, dto);
  }

  @ApiResponse({ status: 204, description: 'An own day deleted' })
  @HttpCode(204)
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.calendar.remove(id);
  }
}
