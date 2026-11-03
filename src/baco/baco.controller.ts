import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';
import { type Session } from '../types/auth';
import { BacoCountResponseDto, BacoSettingsDto } from './baco.dto';
import { BacoService } from './baco.service';

// Every signed-in account may count; only administrators change the settings
@ApiTags('Baco')
@ApiBearerAuth()
@Controller('baco')
export class BacoController {
  constructor(private readonly bacoService: BacoService) {}

  @ApiResponse({
    status: 200,
    description: "The total, today's clicks and the months",
    type: BacoCountResponseDto,
  })
  @Get()
  get(): Promise<BacoCountResponseDto> {
    return this.bacoService.get();
  }

  @ApiResponse({
    status: 201,
    description: 'One more Baco, registered with its time',
    type: BacoCountResponseDto,
  })
  @Post()
  click(@CurrentUser() current: Session): Promise<BacoCountResponseDto> {
    return this.bacoService.click(current.id);
  }

  @ApiResponse({
    status: 200,
    description: 'That Baco taken back',
    type: BacoCountResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: "Not one of today's",
  })
  @ApiResponse({ status: 404, description: 'Baco not found' })
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number): Promise<BacoCountResponseDto> {
    return this.bacoService.remove(id);
  }

  @ApiResponse({
    status: 200,
    description: 'The reset hour and price, saved',
    type: BacoSettingsDto,
  })
  @Put('settings')
  @Roles(Role.ADMINISTRATOR)
  saveSettings(@Body() dto: BacoSettingsDto): Promise<BacoSettingsDto> {
    return this.bacoService.saveSettings(dto);
  }
}
