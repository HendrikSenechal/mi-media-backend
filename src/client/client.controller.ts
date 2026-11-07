import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseFloatPipe,
  ParseIntPipe,
  ParseFilePipe,
  Patch,
  Post,
  Put,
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
import { ClientFilter, ClientService, MAX_PHOTO_SIZE } from './client.service';
import {
  AddressSearchResponseDto,
  AddressSuggestionDto,
  ClientListResponseDto,
  ClientResponseDto,
  CreateClientRequestDto,
  FormLinkDto,
  UpdateClientRequestDto,
} from './client.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';
import { ApiPageQuery, pageSlice } from '../common/common.dto';

const FILTERS: ClientFilter[] = ['active', 'inactive', 'all'];

@ApiTags('Clients')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
@Controller('clients')
export class ClientController {
  constructor(private readonly clientService: ClientService) {}

  @ApiResponse({
    status: 200,
    description: 'Clients by name, active ones unless asked otherwise',
    type: ClientListResponseDto,
  })
  @ApiQuery({ name: 'search', required: false, example: 'janssens' })
  @ApiQuery({ name: 'status', required: false, enum: FILTERS })
  @ApiPageQuery()
  @Get()
  async getAll(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<ClientListResponseDto> {
    const filter = FILTERS.includes(status as ClientFilter)
      ? (status as ClientFilter)
      : 'active';
    return this.clientService.getAll(search, filter, pageSlice(page, limit));
  }

  // Declared before GET :id, so "address-search" isn't parsed as an id
  @ApiResponse({
    status: 200,
    description: 'Address suggestions with coordinates (OpenStreetMap)',
    type: AddressSearchResponseDto,
  })
  @ApiResponse({ status: 503, description: 'Address search not available' })
  @ApiQuery({ name: 'q', example: 'Veldstraat 12 Gent' })
  @Get('address-search')
  async searchAddress(@Query('q') q = ''): Promise<AddressSearchResponseDto> {
    return { items: await this.clientService.searchAddress(q) };
  }

  @ApiResponse({
    status: 200,
    description: 'The nearest address to a point (OpenStreetMap)',
    type: AddressSuggestionDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid coordinates' })
  @ApiResponse({ status: 503, description: 'Address search not available' })
  @ApiQuery({ name: 'lat', example: '51.0543' })
  @ApiQuery({ name: 'lon', example: '3.7174' })
  @Get('address-reverse')
  async reverseAddress(
    @Query('lat', ParseFloatPipe) lat: number,
    @Query('lon', ParseFloatPipe) lon: number,
  ): Promise<AddressSuggestionDto | null> {
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      throw new BadRequestException('Invalid coordinates');
    }
    return this.clientService.reverseAddress(lat, lon);
  }

  @ApiResponse({ status: 200, type: FormLinkDto })
  @ApiResponse({ status: 404, description: 'Client not found' })
  @Get(':id/form-link')
  formLink(@Param('id', ParseIntPipe) id: number): Promise<FormLinkDto> {
    return this.clientService.formToken(id);
  }

  @ApiResponse({ status: 201, type: FormLinkDto })
  @ApiResponse({ status: 404, description: 'Client not found' })
  @Post(':id/form-link')
  renewFormLink(@Param('id', ParseIntPipe) id: number): Promise<FormLinkDto> {
    return this.clientService.formToken(id, true);
  }

  @ApiResponse({ status: 200, type: ClientResponseDto })
  @ApiResponse({ status: 404, description: 'Client not found' })
  @Get(':id')
  getById(@Param('id', ParseIntPipe) id: number): Promise<ClientResponseDto> {
    return this.clientService.getById(id);
  }

  @ApiResponse({ status: 201, type: ClientResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Invalid phone, website or enterprise number',
  })
  @ApiResponse({ status: 409, description: 'Enterprise number already used' })
  @Post()
  create(
    @Body() dto: CreateClientRequestDto,
    @CurrentUser() current: Session,
  ): Promise<ClientResponseDto> {
    return this.clientService.create(dto, current.id);
  }

  @ApiResponse({ status: 200, type: ClientResponseDto })
  @ApiResponse({ status: 404, description: 'Client not found' })
  @ApiResponse({ status: 409, description: 'Enterprise number already used' })
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateClientRequestDto,
  ): Promise<ClientResponseDto> {
    return this.clientService.update(id, dto);
  }

  @ApiResponse({
    status: 200,
    description: "Set the client's profile picture; a previous one is deleted",
    type: ClientResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Client not found' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @Put(':id/photo')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_PHOTO_SIZE } }),
  )
  setPhoto(
    @Param('id', ParseIntPipe) id: number,
    // Type and size are checked in the service
    @UploadedFile(new ParseFilePipe({ fileIsRequired: true }))
    file: Express.Multer.File,
  ): Promise<ClientResponseDto> {
    return this.clientService.setPhoto(id, file);
  }

  @ApiResponse({
    status: 200,
    description: "Remove the client's profile picture",
    type: ClientResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Client not found' })
  @Delete(':id/photo')
  removePhoto(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ClientResponseDto> {
    return this.clientService.removePhoto(id);
  }

  @ApiResponse({ status: 204, description: 'Client deleted' })
  @ApiResponse({ status: 404, description: 'Client not found' })
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.clientService.remove(id);
  }
}
