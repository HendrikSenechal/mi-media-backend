import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpCode,
  HttpStatus,
  MaxFileSizeValidator,
  Param,
  ParseFilePipe,
  ParseIntPipe,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { PageService } from './page.service';
import {
  PageImageResponseDto,
  PageResponseDto,
  SetPageImageRequestDto,
} from './page.dto';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';
import { ALLOWED_TYPES, MAX_FILE_SIZE } from '../media/media.constants';

@ApiTags('Pages')
@ApiBearerAuth()
@Controller('pages')
export class PageController {
  constructor(private readonly pageService: PageService) {}

  @ApiResponse({
    status: 200,
    description: 'All images of a website page, grouped per section',
    type: PageResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Page not found' })
  @ApiParam({ name: 'page', example: 'nightlife' })
  @Public()
  @Get(':page')
  async getPage(@Param('page') page: string): Promise<PageResponseDto> {
    return this.pageService.getPage(page);
  }

  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        alt: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description:
      'Put an image in the slot; an image already there is replaced and deleted',
    type: PageImageResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Page or section not found' })
  @ApiParam({ name: 'page', example: 'nightlife' })
  @ApiParam({ name: 'section', example: 'hero' })
  @ApiParam({ name: 'position', example: 1 })
  @Put(':page/sections/:section/:position')
  @Roles(Role.ADMINISTRATOR, Role.EDITOR)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE } }),
  )
  async setImage(
    @Param('page') page: string,
    @Param('section') section: string,
    @Param('position', ParseIntPipe) position: number,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_FILE_SIZE }),
          new FileTypeValidator({ fileType: ALLOWED_TYPES }),
        ],
      }),
    )
    file: Express.Multer.File,
    @Body() dto: SetPageImageRequestDto,
  ): Promise<PageImageResponseDto> {
    return this.pageService.setImage(page, section, position, file, dto);
  }

  @ApiResponse({ status: 204, description: 'Image removed and deleted' })
  @ApiResponse({ status: 404, description: 'No image in this slot' })
  @ApiParam({ name: 'page', example: 'nightlife' })
  @ApiParam({ name: 'section', example: 'work-festival' })
  @ApiParam({ name: 'position', example: 19 })
  @Delete(':page/sections/:section/:position')
  @Roles(Role.ADMINISTRATOR, Role.EDITOR)
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeImage(
    @Param('page') page: string,
    @Param('section') section: string,
    @Param('position', ParseIntPipe) position: number,
  ): Promise<void> {
    return this.pageService.removeImage(page, section, position);
  }
}
