import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsObject,
  IsString,
  IsUrl,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  type NotificationData,
  type NotificationType,
} from '../drizzle/schema';

export class NotificationDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ enum: ['assigned', 'unassigned', 'accepted', 'declined'] })
  type: NotificationType;

  @ApiProperty({ nullable: true, type: Number })
  assignmentId: number | null;

  @ApiProperty({ nullable: true, type: Number })
  commissionId: number | null;

  @ApiProperty({
    description:
      'The job as it was then: assignmentTitle, commissionTitle, startAt, actorName',
  })
  data: NotificationData;

  @ApiProperty()
  read: boolean;

  @ApiProperty({ example: '2026-11-06 14:05:00' })
  createdAt: string;
}

export class NotificationListDto {
  @ApiProperty({ type: [NotificationDto], description: 'Newest first' })
  items: NotificationDto[];

  @ApiProperty({ description: 'How many are unread (also beyond the list)' })
  unread: number;
}

export class PushKeyDto {
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'The VAPID public key; null when push is not set up',
  })
  publicKey: string | null;
}

export class PushKeysDto {
  @ApiProperty()
  @IsString()
  @MaxLength(255)
  p256dh: string;

  @ApiProperty()
  @IsString()
  @MaxLength(255)
  auth: string;
}

export class PushSubscriptionInputDto {
  @ApiProperty({ description: "The browser's push endpoint" })
  @IsUrl({ require_tld: false })
  @MaxLength(700)
  endpoint: string;

  @ApiProperty({ type: PushKeysDto })
  @IsObject()
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;
}

export class PushEndpointDto {
  @ApiProperty()
  @IsString()
  @MaxLength(700)
  endpoint: string;
}
