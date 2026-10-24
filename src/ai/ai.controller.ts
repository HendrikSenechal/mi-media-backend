import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AiService } from './ai.service';
import {
  AltStylesResponseDto,
  AltTextResponseDto,
  UpdateAltStyleRequestDto,
  GenerateAltTextRequestDto,
  TranslateAltTextRequestDto,
} from './ai.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';

@ApiTags('AI')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @ApiResponse({
    status: 200,
    description:
      "An alt text for the photo, from the photo itself, the editor's notes and its page's keywords",
    type: AltTextResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Media not found' })
  @ApiResponse({ status: 429, description: 'Free AI limit reached' })
  @ApiResponse({
    status: 503,
    description: 'AI helper not set up or not answering',
  })
  @Post('alt-text')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  @HttpCode(HttpStatus.OK)
  async generate(
    @Body() dto: GenerateAltTextRequestDto,
  ): Promise<AltTextResponseDto> {
    return { text: await this.aiService.generate(dto) };
  }

  @ApiResponse({
    status: 200,
    description: 'An alt text translated between Dutch and English',
    type: AltTextResponseDto,
  })
  @ApiResponse({ status: 429, description: 'Free AI limit reached' })
  @ApiResponse({
    status: 503,
    description: 'AI helper not set up or not answering',
  })
  @Post('alt-text/translate')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR)
  @HttpCode(HttpStatus.OK)
  async translate(
    @Body() dto: TranslateAltTextRequestDto,
  ): Promise<AltTextResponseDto> {
    return { text: await this.aiService.translate(dto) };
  }

  // ---- Writing style: administrators only ----

  @ApiResponse({
    status: 200,
    description:
      "The helper's writing style per language: notes and example alt texts (the built-in one until saved)",
    type: AltStylesResponseDto,
  })
  @Get('style')
  @Roles(Role.ADMINISTRATOR)
  getStyles(): Promise<AltStylesResponseDto> {
    return this.aiService.getStyles();
  }

  @ApiResponse({ status: 200, type: AltStylesResponseDto })
  @ApiParam({ name: 'language', enum: ['nl', 'en'] })
  @Put('style/:language')
  @Roles(Role.ADMINISTRATOR)
  saveStyle(
    @Param('language') language: string,
    @Body() dto: UpdateAltStyleRequestDto,
  ): Promise<AltStylesResponseDto> {
    return this.aiService.saveStyle(language, dto);
  }

  @ApiResponse({
    status: 200,
    description: 'Back to the built-in style',
    type: AltStylesResponseDto,
  })
  @ApiParam({ name: 'language', enum: ['nl', 'en'] })
  @Delete('style/:language')
  @Roles(Role.ADMINISTRATOR)
  resetStyle(
    @Param('language') language: string,
  ): Promise<AltStylesResponseDto> {
    return this.aiService.resetStyle(language);
  }
}
