import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Post,
  ParseFilePipe,
  Patch,
  Put,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { type AssignmentType } from '../drizzle/schema';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { MAX_AVATAR_SIZE, UserService } from './user.service';
import {
  ChangePasswordRequestDto,
  CreateUserRequestDto,
  ManagedUserResponseDto,
  PublicUserResponseDto,
  RankingDto,
  SaveRankingDto,
  SetUserPasswordRequestDto,
  UpdateManagedUserRequestDto,
  UpdateUserProfileRequestDto,
  UpdateUserSettingsRequestDto,
  UserListResponseDto,
} from './user.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/enums';
import { type Session } from '../types/auth';
import { ParseUserIdPipe } from '../auth/pipes/parseUserId.pipe';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { CheckUserAccessGuard } from '../auth/guards/userAccess.guard';

const TYPES: Record<AssignmentType, AssignmentType> = {
  photo: 'photo',
  video: 'video',
  clips: 'clips',
};

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UserController {
  constructor(private readonly userService: UserService) {}

  // Declared before GET/:id routes; always the signed-in user's own settings
  @ApiResponse({
    status: 200,
    description: "Update the signed-in user's settings (e.g. the webapp theme)",
    type: PublicUserResponseDto,
  })
  @Patch('me/settings')
  async updateMySettings(
    @CurrentUser() user: Session,
    @Body() dto: UpdateUserSettingsRequestDto,
  ): Promise<PublicUserResponseDto> {
    return this.userService.updateSettings(user.id, dto);
  }

  @ApiResponse({
    status: 200,
    description: "Update the signed-in user's name and email",
    type: PublicUserResponseDto,
  })
  @ApiResponse({ status: 409, description: 'Email address already in use' })
  @Patch('me/profile')
  async updateMyProfile(
    @CurrentUser() user: Session,
    @Body() dto: UpdateUserProfileRequestDto,
  ): Promise<PublicUserResponseDto> {
    return this.userService.updateProfile(user.id, dto);
  }

  @ApiResponse({
    status: 204,
    description: "Change the signed-in user's password",
  })
  @ApiResponse({ status: 400, description: 'Current password is incorrect' })
  @Patch('me/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changeMyPassword(
    @CurrentUser() user: Session,
    @Body() dto: ChangePasswordRequestDto,
  ): Promise<void> {
    await this.userService.changePassword(user.id, dto);
  }

  @ApiResponse({
    status: 200,
    description:
      "Set the signed-in user's profile picture; a previous one is deleted",
    type: PublicUserResponseDto,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @Put('me/avatar')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_SIZE } }),
  )
  async setMyAvatar(
    @CurrentUser() user: Session,
    // Type and size are checked in the service
    @UploadedFile(new ParseFilePipe({ fileIsRequired: true }))
    file: Express.Multer.File,
  ): Promise<PublicUserResponseDto> {
    return this.userService.setAvatar(user.id, file);
  }

  @ApiResponse({
    status: 200,
    description: "Remove the signed-in user's profile picture",
    type: PublicUserResponseDto,
  })
  @Delete('me/avatar')
  async removeMyAvatar(
    @CurrentUser() user: Session,
  ): Promise<PublicUserResponseDto> {
    return this.userService.removeAvatar(user.id);
  }

  // ---- User management: administrators and managers (see Role) ----

  @ApiResponse({
    status: 200,
    description: 'Every account (administrators and managers)',
    type: UserListResponseDto,
  })
  @Get()
  @Roles(Role.ADMINISTRATOR, Role.MANAGER)
  async getAll(): Promise<UserListResponseDto> {
    return { items: await this.userService.getAll() };
  }

  // Declared before the :id routes
  @ApiResponse({
    status: 200,
    description: 'Who does each kind of work, first in rank first',
    type: RankingDto,
  })
  @Get('ranking')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER)
  ranking(): Promise<RankingDto> {
    return this.userService.ranking();
  }

  @ApiResponse({
    status: 200,
    description: 'The new order for one kind of work',
    type: RankingDto,
  })
  @ApiParam({ name: 'type', enum: TYPES })
  @Put('ranking/:type')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER)
  saveRanking(
    @Param('type', new ParseEnumPipe(TYPES)) type: AssignmentType,
    @Body() dto: SaveRankingDto,
  ): Promise<RankingDto> {
    return this.userService.saveRanking(type, dto.userIds);
  }

  @ApiResponse({
    status: 201,
    description: 'Create an account (administrators and managers)',
    type: ManagedUserResponseDto,
  })
  @ApiResponse({ status: 409, description: 'Email address already in use' })
  @Post()
  @Roles(Role.ADMINISTRATOR, Role.MANAGER)
  create(
    @Body() dto: CreateUserRequestDto,
    @CurrentUser() current: Session,
  ): Promise<ManagedUserResponseDto> {
    return this.userService.create(dto, current);
  }

  @ApiResponse({
    status: 200,
    description:
      "Change an account's details, role or status (administrators and managers)",
    type: ManagedUserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Not on your own role/status, or it would leave no active administrator',
  })
  @ApiParam({ name: 'id', type: Number, example: 2 })
  @Patch(':id')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER)
  updateManaged(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateManagedUserRequestDto,
    @CurrentUser() current: Session,
  ): Promise<ManagedUserResponseDto> {
    return this.userService.updateManaged(id, current, dto);
  }

  @ApiResponse({
    status: 204,
    description: "Set an account's password (administrators and managers)",
  })
  @ApiParam({ name: 'id', type: Number, example: 2 })
  @Put(':id/password')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER)
  @HttpCode(HttpStatus.NO_CONTENT)
  setPassword(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SetUserPasswordRequestDto,
    @CurrentUser() current: Session,
  ): Promise<void> {
    return this.userService.setPassword(id, dto.newPassword, current);
  }

  @ApiResponse({
    status: 204,
    description:
      'Delete an account (administrators and managers, never your own)',
  })
  @ApiParam({ name: 'id', type: Number, example: 2 })
  @Delete(':id')
  @Roles(Role.ADMINISTRATOR, Role.MANAGER)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() current: Session,
  ): Promise<void> {
    return this.userService.remove(id, current);
  }

  @ApiResponse({
    status: 200,
    description: 'Get user by ID, or the signed-in user with "me"',
    type: PublicUserResponseDto,
  })
  @ApiResponse({ status: 401, description: 'You need to be signed in' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiParam({ name: 'id', type: String, example: 'me' })
  @Get(':id')
  @UseGuards(CheckUserAccessGuard)
  async getUserById(
    @Param('id', ParseUserIdPipe) id: 'me' | number,
    @CurrentUser() user: Session,
  ): Promise<PublicUserResponseDto> {
    const userId = id === 'me' ? user.id : id;
    return this.userService.getById(userId);
  }
}
