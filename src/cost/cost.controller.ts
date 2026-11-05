import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseFilePipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { MAX_RECEIPT_SIZE } from '../media/media.constants';
import { CostService } from './cost.service';
import {
  CostListResponseDto,
  CostReceiptDto,
  CostResponseDto,
  CreateCostRequestDto,
  UpdateCostRequestDto,
} from './cost.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';

@ApiTags('Costs')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('costs')
export class CostController {
  constructor(private readonly costService: CostService) {}

  @ApiResponse({
    status: 200,
    description: "A year's costs, newest first",
    type: CostListResponseDto,
  })
  @ApiQuery({
    name: 'year',
    required: false,
    example: 2026,
    description: 'This year when left out',
  })
  @Get()
  async getAll(@Query('year') year?: string): Promise<CostListResponseDto> {
    const which =
      year && /^\d{4}$/.test(year) ? Number(year) : new Date().getFullYear();
    return { items: await this.costService.getAll(which) };
  }

  @ApiResponse({
    status: 201,
    description: 'A receipt (image or PDF) for a cost being filled in',
    type: CostReceiptDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Not an image or PDF, or too large',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @Post('receipts')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_RECEIPT_SIZE } }),
  )
  async uploadReceipt(
    // Type and size are checked in the service
    @UploadedFile(new ParseFilePipe({ fileIsRequired: true }))
    file: Express.Multer.File,
  ): Promise<CostReceiptDto> {
    return this.costService.uploadReceipt(file);
  }

  @ApiResponse({ status: 204, description: 'Delete a receipt no cost has' })
  @ApiResponse({ status: 409, description: 'The receipt belongs to a cost' })
  @Delete('receipts/:mediaId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async discardReceipt(
    @Param('mediaId', ParseIntPipe) mediaId: number,
  ): Promise<void> {
    return this.costService.discardReceipt(mediaId);
  }

  @ApiResponse({
    status: 201,
    description: 'A new cost',
    type: CostResponseDto,
  })
  @Post()
  async create(
    @Body() dto: CreateCostRequestDto,
    @CurrentUser() current: Session,
  ): Promise<CostResponseDto> {
    return this.costService.create(dto, current.id);
  }

  @ApiResponse({
    status: 200,
    description: 'The changed cost',
    type: CostResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Cost not found' })
  @Patch(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCostRequestDto,
  ): Promise<CostResponseDto> {
    return this.costService.update(id, dto);
  }

  @ApiResponse({ status: 204, description: 'Delete a cost' })
  @ApiResponse({ status: 404, description: 'Cost not found' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.costService.remove(id);
  }
}
