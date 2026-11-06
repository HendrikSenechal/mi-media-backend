import {
  BadRequestException,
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { type Actor, CommissionService } from './commission.service';
import {
  AssignmentInputDto,
  AssignmentResponseDto,
  COMMISSION_STATUSES,
  CalendarResponseDto,
  CommissionListResponseDto,
  CommissionResponseDto,
  CreateCommissionDto,
  DashboardResponseDto,
  EmployeeOptionListDto,
  UpdateAssignmentDto,
  UpdateCommissionDto,
} from './commission.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';
import { ApiPageQuery, pageSlice } from '../common/common.dto';
import { type CommissionStatus } from '../drizzle/schema';

// Who's doing it, and whether they may assign employees (administrators and
// managers)
const actor = (current: Session): Actor => ({
  id: current.id,
  canAssign: current.roles.some(
    (role) => role === Role.ADMINISTRATOR || role === Role.MANAGER,
  ),
});

@ApiTags('Commissions')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('commissions')
export class CommissionController {
  constructor(private readonly commissionService: CommissionService) {}

  @ApiResponse({ status: 200, type: CommissionListResponseDto })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'status', required: false, enum: COMMISSION_STATUSES })
  @ApiQuery({ name: 'clientId', required: false, type: Number })
  @ApiQuery({
    name: 'year',
    required: false,
    type: Number,
    description:
      'The fiscal year they are booked in (by the day they end); from this year on also those without days',
  })
  @ApiPageQuery()
  @Get()
  async getAll(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('clientId') clientId?: string,
    @Query('near') near?: string,
    @Query('year') year?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<CommissionListResponseDto> {
    return this.commissionService.getAll({
      search,
      status: COMMISSION_STATUSES.includes(status as CommissionStatus)
        ? (status as CommissionStatus)
        : undefined,
      clientId:
        clientId && /^\d+$/.test(clientId) ? Number(clientId) : undefined,
      near: near && /^\d{4}-\d{2}-\d{2}$/.test(near) ? near : undefined,
      year: year && /^\d{4}$/.test(year) ? Number(year) : undefined,
      slice: pageSlice(page, limit),
    });
  }

  @ApiResponse({
    status: 200,
    description: 'The assignments planned on those days, for the calendar',
    type: CalendarResponseDto,
  })
  @ApiQuery({ name: 'from', example: '2027-06-01' })
  @ApiQuery({ name: 'to', example: '2027-06-30', description: 'Included' })
  @Get('calendar')
  async calendar(
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<CalendarResponseDto> {
    const day = /^\d{4}-\d{2}-\d{2}$/;
    if (!from || !to || !day.test(from) || !day.test(to) || to < from) {
      throw new BadRequestException('from and to are days, from first');
    }
    return { items: await this.commissionService.calendar(from, to) };
  }

  // Every signed-in role, for now (the figures too)
  @ApiResponse({
    status: 200,
    description: "This year's figures and the coming commissions you work on",
    type: DashboardResponseDto,
  })
  @Roles(
    Role.ADMINISTRATOR,
    Role.MANAGER,
    Role.EDITOR,
    Role.EMPLOYEE,
    Role.CLIENT,
  )
  @ApiQuery({
    name: 'year',
    required: false,
    type: Number,
    description: 'The fiscal year of the figures; this one when left out',
  })
  @Get('dashboard')
  dashboard(
    @CurrentUser() current: Session,
    @Query('year') year?: string,
  ): Promise<DashboardResponseDto> {
    return this.commissionService.dashboard(
      current.id,
      year && /^\d{4}$/.test(year) ? Number(year) : undefined,
    );
  }

  // Declared before GET :id, so "employees" isn't parsed as an id
  @ApiResponse({
    status: 200,
    description: 'Who can do an assignment: active accounts except clients',
    type: EmployeeOptionListDto,
  })
  @Get('employees')
  async employeeOptions(): Promise<EmployeeOptionListDto> {
    return { items: await this.commissionService.employeeOptions() };
  }

  @ApiResponse({ status: 200, type: CommissionResponseDto })
  @ApiResponse({ status: 404, description: 'Commission not found' })
  @Get(':id')
  getById(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<CommissionResponseDto> {
    return this.commissionService.getById(id);
  }

  @ApiResponse({ status: 201, type: CommissionResponseDto })
  @ApiResponse({
    status: 409,
    description: 'The request was already converted',
  })
  @Post()
  create(
    @Body() dto: CreateCommissionDto,
    @CurrentUser() current: Session,
  ): Promise<CommissionResponseDto> {
    return this.commissionService.create(dto, actor(current));
  }

  @ApiResponse({ status: 200, type: CommissionResponseDto })
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCommissionDto,
  ): Promise<CommissionResponseDto> {
    return this.commissionService.update(id, dto);
  }

  @ApiResponse({ status: 204, description: 'Deleted, with its assignments' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.commissionService.remove(id);
  }

  @ApiResponse({ status: 201, type: AssignmentResponseDto })
  @Post(':id/assignments')
  addAssignment(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AssignmentInputDto,
    @CurrentUser() current: Session,
  ): Promise<AssignmentResponseDto> {
    return this.commissionService.addAssignment(id, dto, actor(current));
  }

  @ApiResponse({
    status: 200,
    description:
      'Change an assignment; periods, when given, replace the old ones',
    type: AssignmentResponseDto,
  })
  @Patch('assignments/:assignmentId')
  updateAssignment(
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @Body() dto: UpdateAssignmentDto,
    @CurrentUser() current: Session,
  ): Promise<AssignmentResponseDto> {
    return this.commissionService.updateAssignment(
      assignmentId,
      dto,
      actor(current),
    );
  }

  @ApiResponse({ status: 204, description: 'Deleted' })
  @ApiResponse({
    status: 400,
    description: "It's the commission's last assignment",
  })
  @Delete('assignments/:assignmentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeAssignment(
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
  ): Promise<void> {
    return this.commissionService.removeAssignment(assignmentId);
  }
}
