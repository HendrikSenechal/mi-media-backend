import { Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { BacoCountResponseDto } from './baco.dto';
import { BacoService } from './baco.service';

// Every signed-in account may count
@ApiTags('Baco')
@ApiBearerAuth()
@Controller('baco')
export class BacoController {
  constructor(private readonly bacoService: BacoService) {}

  @ApiResponse({
    status: 200,
    description: 'The total and the latest clicks',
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
}
