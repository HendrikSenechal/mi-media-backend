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
import { ChecklistService } from './checklist.service';
import {
  ChecklistItemResponseDto,
  CreateChecklistItemRequestDto,
  UpdateChecklistItemRequestDto,
} from './checklist.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';

@ApiTags('Checklist')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('checklist')
export class ChecklistController {
  constructor(private readonly checklistService: ChecklistService) {}

  @ApiResponse({
    status: 200,
    description: 'All checklist items, oldest first',
    type: [ChecklistItemResponseDto],
  })
  @Get()
  async getAll(): Promise<ChecklistItemResponseDto[]> {
    return this.checklistService.getAll();
  }

  @ApiResponse({
    status: 201,
    description: 'Add an item to the checklist',
    type: ChecklistItemResponseDto,
  })
  @Post()
  async create(
    @Body() dto: CreateChecklistItemRequestDto,
  ): Promise<ChecklistItemResponseDto> {
    return this.checklistService.create(dto);
  }

  @ApiResponse({
    status: 200,
    description: 'Check or uncheck an item',
    type: ChecklistItemResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Item not found' })
  @Patch(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateChecklistItemRequestDto,
  ): Promise<ChecklistItemResponseDto> {
    return this.checklistService.update(id, dto);
  }

  // Declared before DELETE :id, so "checked" isn't parsed as an id
  @ApiResponse({ status: 204, description: 'Delete all checked items' })
  @Delete('checked')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeChecked(): Promise<void> {
    await this.checklistService.removeChecked();
  }

  @ApiResponse({ status: 204, description: 'Delete an item' })
  @ApiResponse({ status: 404, description: 'Item not found' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.checklistService.remove(id);
  }
}
