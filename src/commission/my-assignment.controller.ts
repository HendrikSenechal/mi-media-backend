import { Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CommissionService } from './commission.service';
import { MyAssignmentDto, MyAssignmentListDto } from './commission.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';

// Your own jobs, for everyone on the team: see them, and say whether you're
// available for one you're asked to do
@ApiTags('My assignments')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR, Role.EMPLOYEE)
@Controller('my-assignments')
export class MyAssignmentController {
  constructor(private readonly commissionService: CommissionService) {}

  @ApiResponse({
    status: 200,
    description:
      'Your jobs: those waiting for your answer first, then by first day (from a month ago on)',
    type: MyAssignmentListDto,
  })
  @Get()
  async list(@CurrentUser() current: Session): Promise<MyAssignmentListDto> {
    return { items: await this.commissionService.myAssignments(current.id) };
  }

  @ApiResponse({ status: 200, type: MyAssignmentDto })
  @ApiResponse({ status: 404, description: 'Not one of your jobs' })
  @Get(':id')
  get(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() current: Session,
  ): Promise<MyAssignmentDto> {
    return this.commissionService.myAssignment(current.id, id);
  }

  @ApiResponse({
    status: 201,
    description: "You're available and do it; who assigned you hears so",
    type: MyAssignmentDto,
  })
  @ApiResponse({ status: 409, description: 'Not waiting for your answer' })
  @Post(':id/accept')
  accept(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() current: Session,
  ): Promise<MyAssignmentDto> {
    return this.commissionService.respond(current.id, id, true);
  }

  @ApiResponse({
    status: 201,
    description:
      "You can't: you're taken off it, and who assigned you hears so",
    type: MyAssignmentDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Not waiting for your answer: once confirmed, you stay on it',
  })
  @Post(':id/decline')
  decline(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() current: Session,
  ): Promise<MyAssignmentDto> {
    return this.commissionService.respond(current.id, id, false);
  }
}
