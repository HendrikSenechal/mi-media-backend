import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, count, desc, eq, inArray, isNull } from 'drizzle-orm';
import * as webpush from 'web-push';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import {
  notification,
  pushSubscription,
  user,
  type NotificationData,
  type NotificationType,
} from '../drizzle/schema';
import { type ServerConfig } from '../config/configuration';
import { MailService } from './mail.service';
import { notificationPath, notificationText } from './notification.texts';
import {
  NotificationListDto,
  PushSubscriptionInputDto,
} from './notification.dto';

// The notifications a user sees at the bell
const LISTED = 50;

export interface NotifyInput {
  userId: number;
  type: NotificationType;
  actorId?: number | null;
  assignmentId?: number | null;
  commissionId?: number | null;
  data: NotificationData;
}

/**
 * Notifications: kept for the bell in the webapp, and sent to the user's
 * phones and browsers as a push message, or as an email when they have
 * push on nowhere.
 */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private readonly pushKey: string;
  private readonly webappUrl: string;

  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly mail: MailService,
    config: ConfigService<ServerConfig>,
  ) {
    const push = config.get('push', { infer: true })!;
    this.pushKey = push.publicKey && push.privateKey ? push.publicKey : '';
    if (this.pushKey) {
      webpush.setVapidDetails(push.subject, push.publicKey, push.privateKey);
    }
    this.webappUrl = (config.get('webappUrl', { infer: true }) ?? '').replace(
      /\/$/,
      '',
    );
  }

  /**
   * Keeps the notification and sends it. Sending happens after, without
   * waiting: a phone that's slow to answer doesn't hold up the change.
   */
  async notify(input: NotifyInput): Promise<void> {
    await this.db.insert(notification).values({
      userId: input.userId,
      type: input.type,
      actorId: input.actorId ?? null,
      assignmentId: input.assignmentId ?? null,
      commissionId: input.commissionId ?? null,
      data: input.data,
    });
    void this.deliver(input).catch((error) =>
      this.logger.warn(`Delivering a notification failed: ${String(error)}`),
    );
  }

  async list(userId: number): Promise<NotificationListDto> {
    const rows = await this.db
      .select()
      .from(notification)
      .where(eq(notification.userId, userId))
      .orderBy(desc(notification.createdAt), desc(notification.id))
      .limit(LISTED);
    const [{ unread }] = await this.db
      .select({ unread: count() })
      .from(notification)
      .where(and(eq(notification.userId, userId), isNull(notification.readAt)));
    return {
      unread: Number(unread),
      items: rows.map((row) => ({
        id: row.id,
        type: row.type,
        assignmentId: row.assignmentId,
        commissionId: row.commissionId,
        data: row.data,
        read: row.readAt !== null,
        // Stored in UTC: sent as such, so the browser shows it in its own time
        createdAt: `${row.createdAt.replace(' ', 'T')}Z`,
      })),
    };
  }

  async markRead(userId: number, id: number): Promise<void> {
    const [found] = await this.db
      .select({ id: notification.id })
      .from(notification)
      .where(and(eq(notification.id, id), eq(notification.userId, userId)));
    if (!found) throw new NotFoundException('No such notification');
    await this.db
      .update(notification)
      .set({ readAt: now() })
      .where(and(eq(notification.id, id), isNull(notification.readAt)));
  }

  async markAllRead(userId: number): Promise<void> {
    await this.db
      .update(notification)
      .set({ readAt: now() })
      .where(and(eq(notification.userId, userId), isNull(notification.readAt)));
  }

  /** The key a browser subscribes with; empty when push isn't set up. */
  publicKey(): string {
    return this.pushKey;
  }

  /** This browser gets the user's push messages (taken over from whoever had it). */
  async subscribe(userId: number, dto: PushSubscriptionInputDto) {
    await this.db
      .delete(pushSubscription)
      .where(eq(pushSubscription.endpoint, dto.endpoint));
    await this.db.insert(pushSubscription).values({
      userId,
      endpoint: dto.endpoint,
      p256dh: dto.keys.p256dh,
      auth: dto.keys.auth,
    });
  }

  async unsubscribe(userId: number, endpoint: string): Promise<void> {
    await this.db
      .delete(pushSubscription)
      .where(
        and(
          eq(pushSubscription.userId, userId),
          eq(pushSubscription.endpoint, endpoint),
        ),
      );
  }

  // Push to each of the user's browsers; an email when there are none (or
  // push isn't set up)
  private async deliver(input: NotifyInput) {
    const { title, body } = notificationText(input.type, input.data);
    const path = notificationPath(
      input.type,
      input.assignmentId ?? null,
      input.commissionId ?? null,
    );
    const subscriptions = this.pushKey
      ? await this.db
          .select()
          .from(pushSubscription)
          .where(eq(pushSubscription.userId, input.userId))
      : [];

    const gone: number[] = [];
    let delivered = 0;
    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify({
            title,
            body,
            url: path,
            tag: `${input.type}-${input.assignmentId ?? ''}`,
          }),
          { TTL: 24 * 60 * 60 },
        );
        delivered++;
      } catch (error) {
        // Unsubscribed or expired: not tried again
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(sub.id);
        else this.logger.warn(`Push failed (${status ?? 'no status'})`);
      }
    }
    if (gone.length) {
      await this.db
        .delete(pushSubscription)
        .where(inArray(pushSubscription.id, gone));
    }
    if (delivered) return;

    const [to] = await this.db
      .select({ email: user.email, name: user.name })
      .from(user)
      .where(eq(user.id, input.userId));
    if (!to) return;
    const link = this.webappUrl ? `\n\n${this.webappUrl}${path}` : '';
    await this.mail.send(
      to.email,
      title,
      `Hallo ${to.name},\n\n${body}${link}\n\nMi Media`,
    );
  }
}

// Now in Belgian time, like the other DATETIME columns
const now = () =>
  new Date()
    .toLocaleString('sv-SE', { timeZone: 'Europe/Brussels' })
    .slice(0, 19);
