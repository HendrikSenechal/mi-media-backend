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
  Put,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CommissionExtractService } from './commission-extract.service';
import { ExtractedCommissionDto } from './commission-extract.dto';
import {
  type Actor,
  COMMISSION_SORTS,
  CommissionService,
} from './commission.service';
import {
  AssignmentInputDto,
  AssignmentResponseDto,
  COMMISSION_STATUSES,
  CalendarResponseDto,
  CommissionListResponseDto,
  CommissionResponseDto,
  CreateCommissionDto,
  DashboardResponseDto,
  DeliveryListDto,
  AskEmployeeDto,
  DeliveryTermsDto,
  DoubleBookingListDto,
  EmployeeOptionListDto,
  OwedListDto,
  PayFeesDto,
  StandardRatesDto,
  UpdateAssignmentDto,
  UpdateCommissionDto,
} from './commission.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';
import { ApiPageQuery, pageSlice } from '../common/common.dto';
import { type CommissionStatus } from '../drizzle/schema';

// Who's doing it, and whether they may assign employees and set their fees
// (administrators and managers)
const actor = (current: Session): Actor => ({
  id: current.id,
  canAssign: current.roles.some(
    (role) => role === Role.ADMINISTRATOR || role === Role.MANAGER,
  ),
});

// Who sees the business's figures; employees (subcontractors) and clients
// don't
const FIGURES_ROLES: string[] = [Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR];

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Screenshots of a conversation to read into a commission
const MAX_SCREENSHOTS = 8;
const MAX_SCREENSHOT_SIZE = 10 * 1024 * 1024; // 10 MB

@ApiTags('Commissions')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('commissions')
export class CommissionController {
  constructor(
    private readonly commissionService: CommissionService,
    private readonly extractService: CommissionExtractService,
  ) {}

  @ApiResponse({ status: 200, type: CommissionListResponseDto })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'status', required: false, enum: COMMISSION_STATUSES })
  @ApiQuery({ name: 'clientId', required: false, type: Number })
  @ApiQuery({
    name: 'employees',
    required: false,
    example: '21,22',
    description: 'Only commissions with a job for one of these people (ids)',
  })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: COMMISSION_SORTS,
    description:
      'By day (upcoming first, then past), or by status and then by day; without it, the newest made first',
  })
  @ApiPageQuery()
  @Get()
  async getAll(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('clientId') clientId?: string,
    @Query('employees') employees?: string,
    @Query('near') near?: string,
    @Query('sort') sort?: string,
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
      employeeIds: (employees ?? '')
        .split(',')
        .filter((id) => /^\d+$/.test(id))
        .map(Number),
      near: near && /^\d{4}-\d{2}-\d{2}$/.test(near) ? near : undefined,
      sort: COMMISSION_SORTS.find((value) => value === sort),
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

  // Every signed-in role; the figures only for those running the business
  @ApiResponse({
    status: 200,
    description:
      "This year's figures (administrators, managers and editors) and the coming commissions you work on",
    type: DashboardResponseDto,
  })
  @Roles(
    Role.ADMINISTRATOR,
    Role.MANAGER,
    Role.EDITOR,
    Role.EMPLOYEE,
    Role.CLIENT,
  )
  @Get('dashboard')
  dashboard(@CurrentUser() current: Session): Promise<DashboardResponseDto> {
    return this.commissionService.dashboard(
      current.id,
      current.roles.some((role) => FIGURES_ROLES.includes(role)),
    );
  }

  // The routes below are declared before GET :id, so their names aren't
  // parsed as an id

  @ApiResponse({
    status: 200,
    description:
      'What is still owed to the ones doing the jobs: unpaid fees per person',
    type: OwedListDto,
  })
  @Roles(Role.ADMINISTRATOR, Role.MANAGER)
  @Get('fees')
  owed(): Promise<OwedListDto> {
    return this.commissionService.owed();
  }

  @ApiResponse({
    status: 201,
    description: 'These fees marked as paid; what is still owed',
    type: OwedListDto,
  })
  @ApiResponse({ status: 400, description: 'One of them has no fee' })
  @Roles(Role.ADMINISTRATOR, Role.MANAGER)
  @Post('fees/paid')
  payFees(@Body() dto: PayFeesDto): Promise<OwedListDto> {
    return this.commissionService.payFees(dto.assignmentIds, dto.paidAt);
  }

  @ApiResponse({
    status: 200,
    description:
      'Double bookings: people with two jobs at the same time, from a day on',
    type: DoubleBookingListDto,
  })
  @ApiQuery({
    name: 'from',
    required: false,
    example: '2027-06-01',
    description: 'Today when left out',
  })
  @Get('double-bookings')
  async doubleBookings(
    @Query('from') from?: string,
  ): Promise<DoubleBookingListDto> {
    if (from !== undefined && !DAY.test(from)) {
      throw new BadRequestException('from is a day: 2027-06-01');
    }
    const today = new Date()
      .toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' })
      .slice(0, 10);
    return {
      items: await this.commissionService.doubleBookings(from ?? today),
    };
  }

  @ApiResponse({
    status: 200,
    description:
      'Deliveries still to make that are late or due within the days asked for',
    type: DeliveryListDto,
  })
  @ApiQuery({
    name: 'within',
    required: false,
    type: Number,
    example: 7,
    description: 'Days ahead, 0 to 365; 7 when left out',
  })
  @Get('deliveries')
  async deliveries(@Query('within') within?: string): Promise<DeliveryListDto> {
    const days = within === undefined ? 7 : Number(within);
    if (!Number.isInteger(days) || days < 0 || days > 365) {
      throw new BadRequestException('within is a number of days, 0 to 365');
    }
    return { items: await this.commissionService.deliveries(days) };
  }

  @ApiResponse({
    status: 200,
    description:
      "Days from a job's last day until it's to be delivered, per kind of work",
    type: DeliveryTermsDto,
  })
  @Get('delivery-terms')
  deliveryTerms(): Promise<DeliveryTermsDto> {
    return this.commissionService.deliveryTerms();
  }

  @ApiResponse({
    status: 200,
    description: 'The delivery terms, saved',
    type: DeliveryTermsDto,
  })
  @Roles(Role.ADMINISTRATOR)
  @Put('delivery-terms')
  saveDeliveryTerms(@Body() dto: DeliveryTermsDto): Promise<DeliveryTermsDto> {
    return this.commissionService.saveDeliveryTerms(dto);
  }

  @ApiResponse({
    status: 200,
    description:
      'What a job of each kind costs when there are no earlier ones to go by',
    type: StandardRatesDto,
  })
  @Roles(Role.ADMINISTRATOR)
  @Get('standard-rates')
  standardRates(): Promise<StandardRatesDto> {
    return this.commissionService.standardRates();
  }

  @ApiResponse({ status: 200, type: StandardRatesDto })
  @Roles(Role.ADMINISTRATOR)
  @Put('standard-rates')
  saveStandardRates(@Body() dto: StandardRatesDto): Promise<StandardRatesDto> {
    return this.commissionService.saveStandardRates(dto);
  }

  @ApiResponse({
    status: 200,
    description:
      'Someone put on a job nobody is on yet, and asked (administrators and managers)',
    type: AssignmentResponseDto,
  })
  @ApiResponse({ status: 409, description: 'Someone is on it already' })
  @HttpCode(HttpStatus.OK)
  @Post('assignments/:id/ask')
  ask(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AskEmployeeDto,
    @CurrentUser() current: Session,
  ): Promise<AssignmentResponseDto> {
    return this.commissionService.ask(id, dto.employeeId, actor(current));
  }

  // Declared before GET :id, so "employees" isn't parsed as an id
  @ApiResponse({
    status: 200,
    description: 'Who can do an assignment: active accounts except clients',
    type: EmployeeOptionListDto,
  })
  @Get('employees')
  async employeeOptions(
    @CurrentUser() current: Session,
  ): Promise<EmployeeOptionListDto> {
    return {
      items: await this.commissionService.employeeOptions(actor(current)),
    };
  }

  @ApiResponse({ status: 200, type: CommissionResponseDto })
  @ApiResponse({ status: 404, description: 'Commission not found' })
  @Get(':id')
  getById(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<CommissionResponseDto> {
    return this.commissionService.getById(id);
  }

  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description:
      'Screenshots of a conversation with a client (a chat, an email) read by the AI into the new commission form; nothing is saved',
    type: ExtractedCommissionDto,
  })
  @ApiResponse({ status: 429, description: 'The AI is at its free limit' })
  @ApiResponse({ status: 503, description: 'No AI key, or no answer' })
  @HttpCode(HttpStatus.OK)
  @Post('extract')
  @UseInterceptors(
    FilesInterceptor('files', MAX_SCREENSHOTS, {
      limits: { fileSize: MAX_SCREENSHOT_SIZE },
    }),
  )
  async extract(
    @UploadedFiles() files: Express.Multer.File[] = [],
  ): Promise<ExtractedCommissionDto> {
    return this.extractService.extract(files);
  }

  @ApiResponse({
    status: 200,
    description:
      'A request from the website read by the AI into the new commission form; nothing is saved',
    type: ExtractedCommissionDto,
  })
  @ApiResponse({ status: 404, description: 'No such request' })
  @ApiResponse({ status: 429, description: 'The AI is at its free limit' })
  @ApiResponse({ status: 503, description: 'No AI key, or no answer' })
  @HttpCode(HttpStatus.OK)
  @Post('extract/request/:requestId')
  extractRequest(
    @Param('requestId', ParseIntPipe) requestId: number,
  ): Promise<ExtractedCommissionDto> {
    return this.extractService.extractRequest(requestId);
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
    @CurrentUser() current: Session,
  ): Promise<CommissionResponseDto> {
    return this.commissionService.update(id, dto, actor(current));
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
