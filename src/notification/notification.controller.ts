import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { NotificationService } from './notification.service';
import {
  NotificationListDto,
  PushEndpointDto,
  PushKeyDto,
  PushSubscriptionInputDto,
} from './notification.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';

@ApiTags('Notifications')
@ApiBearerAuth()
@Roles(Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR, Role.EMPLOYEE)
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @ApiResponse({
    status: 200,
    description: 'Your latest notifications, and how many are unread',
    type: NotificationListDto,
  })
  @Get()
  list(@CurrentUser() current: Session): Promise<NotificationListDto> {
    return this.notificationService.list(current.id);
  }

  @ApiResponse({ status: 204, description: 'All read' })
  @Post('read')
  @HttpCode(HttpStatus.NO_CONTENT)
  markAllRead(@CurrentUser() current: Session): Promise<void> {
    return this.notificationService.markAllRead(current.id);
  }

  @ApiResponse({ status: 204, description: 'Read' })
  @ApiResponse({ status: 404, description: 'Not one of yours' })
  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  markRead(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() current: Session,
  ): Promise<void> {
    return this.notificationService.markRead(current.id, id);
  }

  @ApiResponse({
    status: 200,
    description: 'The key a browser subscribes to push messages with',
    type: PushKeyDto,
  })
  @Get('push-key')
  pushKey(): PushKeyDto {
    return { publicKey: this.notificationService.publicKey() || null };
  }

  @ApiResponse({ status: 204, description: 'This browser gets your pushes' })
  @Post('push-subscriptions')
  @HttpCode(HttpStatus.NO_CONTENT)
  subscribe(
    @Body() dto: PushSubscriptionInputDto,
    @CurrentUser() current: Session,
  ): Promise<void> {
    return this.notificationService.subscribe(current.id, dto);
  }

  @ApiResponse({ status: 204, description: 'No more pushes to it' })
  @Post('push-subscriptions/remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  unsubscribe(
    @Body() dto: PushEndpointDto,
    @CurrentUser() current: Session,
  ): Promise<void> {
    return this.notificationService.unsubscribe(current.id, dto.endpoint);
  }
}
