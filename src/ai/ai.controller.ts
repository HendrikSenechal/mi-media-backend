import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AiService } from './ai.service';
import {
  AltTextResponseDto,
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
}
