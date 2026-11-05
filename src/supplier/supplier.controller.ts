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
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SupplierService } from './supplier.service';
import {
  CreateSupplierRequestDto,
  SupplierListResponseDto,
  SupplierResponseDto,
  UpdateSupplierRequestDto,
} from './supplier.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';

@ApiTags('Suppliers')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('suppliers')
export class SupplierController {
  constructor(private readonly supplierService: SupplierService) {}

  @ApiResponse({
    status: 200,
    description: 'Every supplier, by name',
    type: SupplierListResponseDto,
  })
  @Get()
  async getAll(): Promise<SupplierListResponseDto> {
    return { items: await this.supplierService.getAll() };
  }

  @ApiResponse({ status: 200, type: SupplierResponseDto })
  @ApiResponse({ status: 404, description: 'Supplier not found' })
  @Get(':id')
  async getById(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<SupplierResponseDto> {
    return this.supplierService.getById(id);
  }

  @ApiResponse({ status: 201, type: SupplierResponseDto })
  @ApiResponse({ status: 400, description: 'Not a valid enterprise number' })
  @Post()
  async create(
    @Body() dto: CreateSupplierRequestDto,
  ): Promise<SupplierResponseDto> {
    return this.supplierService.create(dto);
  }

  @ApiResponse({ status: 200, type: SupplierResponseDto })
  @ApiResponse({ status: 404, description: 'Supplier not found' })
  @Patch(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateSupplierRequestDto,
  ): Promise<SupplierResponseDto> {
    return this.supplierService.update(id, dto);
  }

  @ApiResponse({
    status: 204,
    description: 'Delete a supplier; its costs stay',
  })
  @ApiResponse({ status: 404, description: 'Supplier not found' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.supplierService.remove(id);
  }
}
