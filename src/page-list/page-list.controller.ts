import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PageListService } from './page-list.service';
import {
  PageListResponseDto,
  PageListsResponseDto,
  UpdatePageListRequestDto,
} from './page-list.dto';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';

@ApiTags('Page lists')
@ApiBearerAuth()
@Controller('page-lists')
export class PageListController {
  constructor(private readonly pageListService: PageListService) {}

  @ApiResponse({
    status: 200,
    description:
      'Every saved list of the website ({ page: { list: [items] } })',
  })
  @Public()
  @Get()
  getAll() {
    return this.pageListService.getAll();
  }

  @ApiResponse({
    status: 200,
    description: "A page's lists with their fields and saved items",
    type: PageListsResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Page has no editable lists' })
  @ApiParam({ name: 'page', example: 'about' })
  @Get(':page')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  getPage(@Param('page') page: string): Promise<PageListsResponseDto> {
    return this.pageListService.getPage(page);
  }

  @ApiResponse({
    status: 200,
    description:
      'Save all items of a list, in order; photos of removed items are deleted',
    type: PageListResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid items' })
  @ApiParam({ name: 'page', example: 'about' })
  @ApiParam({ name: 'list', example: 'faq' })
  @Put(':page/:list')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  update(
    @Param('page') page: string,
    @Param('list') list: string,
    @Body() dto: UpdatePageListRequestDto,
  ): Promise<PageListResponseDto> {
    return this.pageListService.update(page, list, dto);
  }
}
