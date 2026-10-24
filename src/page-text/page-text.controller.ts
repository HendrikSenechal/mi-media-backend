import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { PageTextService } from './page-text.service';
import {
  PageTextsResponseDto,
  UpdatePageTextsRequestDto,
} from './page-text.dto';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';

@ApiTags('Page texts')
@ApiBearerAuth()
@Controller('page-texts')
export class PageTextController {
  constructor(private readonly pageTextService: PageTextService) {}

  @ApiResponse({
    status: 200,
    description:
      'Every edited text of the website, per language ({ nl: { key: text }, en: { ... } })',
  })
  @Public()
  @Get()
  getAllOverrides() {
    return this.pageTextService.getAllOverrides();
  }

  @ApiResponse({
    status: 200,
    description: "A page's editable texts with their edited values",
    type: PageTextsResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Page has no editable texts' })
  @ApiParam({ name: 'page', example: 'home' })
  @Get(':page')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  getPage(@Param('page') page: string): Promise<PageTextsResponseDto> {
    return this.pageTextService.getPage(page);
  }

  @ApiResponse({
    status: 200,
    description:
      'Save edited texts; an empty text goes back to the default text',
    type: PageTextsResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Unknown text or invalid value' })
  @ApiParam({ name: 'page', example: 'home' })
  @Put(':page')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  update(
    @Param('page') page: string,
    @Body() dto: UpdatePageTextsRequestDto,
  ): Promise<PageTextsResponseDto> {
    return this.pageTextService.update(page, dto);
  }
}
