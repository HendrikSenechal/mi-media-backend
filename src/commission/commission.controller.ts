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
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CommissionService } from './commission.service';
import {
  AssignmentInputDto,
  AssignmentResponseDto,
  COMMISSION_STATUSES,
  CommissionListResponseDto,
  CommissionResponseDto,
  CreateCommissionDto,
  EmployeeOptionListDto,
  UpdateAssignmentDto,
  UpdateCommissionDto,
} from './commission.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';
import { type CommissionStatus } from '../drizzle/schema';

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
    name: 'all',
    required: false,
    example: 'true',
    description: 'Also inactive ones',
  })
  @Get()
  async getAll(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('clientId') clientId?: string,
    @Query('all') all?: string,
  ): Promise<CommissionListResponseDto> {
    const items = await this.commissionService.getAll({
      search,
      status: COMMISSION_STATUSES.includes(status as CommissionStatus)
        ? (status as CommissionStatus)
        : undefined,
      clientId:
        clientId && /^\d+$/.test(clientId) ? Number(clientId) : undefined,
      all: all === 'true',
    });
    return { items };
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
    return this.commissionService.create(dto, current.id);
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
  ): Promise<AssignmentResponseDto> {
    return this.commissionService.addAssignment(id, dto);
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
  ): Promise<AssignmentResponseDto> {
    return this.commissionService.updateAssignment(assignmentId, dto);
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
