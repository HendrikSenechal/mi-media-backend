import {
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiProduces,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { type ServerConfig } from '../config/configuration';
import { eq } from 'drizzle-orm';
import {
  type DatabaseProvider,
  InjectDrizzle,
} from '../drizzle/drizzle.provider';
import { user } from '../drizzle/schema';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/currentUser.decorator';
import { type Session } from '../types/auth';
import { Role } from '../common/enums';
import { CommissionService } from './commission.service';
import { toICalendar } from './calendar-feed';

// Who does jobs, and so has a feed of their own
const FEED_ROLES = [
  Role.ADMINISTRATOR,
  Role.MANAGER,
  Role.EDITOR,
  Role.EMPLOYEE,
];
// Who sees the whole calendar, in the webapp and in the feed of everyone's jobs
const EVERYONE_ROLES = [Role.ADMINISTRATOR, Role.MANAGER, Role.EDITOR];

// From half a year back to two years ahead
const WINDOW_BACK = 183;
const WINDOW_AHEAD = 730;

export class CalendarFeedTokenDto {
  @ApiProperty({
    description:
      "The secret in the feed addresses: /calendar-feed/<token>.ics (your jobs) and /calendar-feed/<token>-all.ics (everyone's)",
  })
  token: string;

  @ApiProperty({ description: "Whether you may follow everyone's jobs too" })
  everyone: boolean;
}

const newToken = () => randomBytes(24).toString('base64url');

@ApiTags('Calendar feed')
@Controller('calendar-feed')
export class CalendarFeedController {
  constructor(
    @InjectDrizzle()
    private readonly db: DatabaseProvider,
    private readonly commissionService: CommissionService,
    private readonly config: ConfigService<ServerConfig>,
  ) {}

  @ApiBearerAuth()
  @ApiResponse({
    status: 200,
    description: "Your feed's secret, made the first time it's asked for",
    type: CalendarFeedTokenDto,
  })
  @Roles(...FEED_ROLES)
  @Get('token')
  async token(@CurrentUser() current: Session): Promise<CalendarFeedTokenDto> {
    const [row] = await this.db
      .select({ token: user.calendarToken, role: user.role })
      .from(user)
      .where(eq(user.id, current.id));
    return {
      token: row?.token ?? (await this.renew(current.id)),
      everyone: EVERYONE_ROLES.includes(row?.role),
    };
  }

  @ApiBearerAuth()
  @ApiResponse({
    status: 201,
    description: 'A new secret: the old address stops working',
    type: CalendarFeedTokenDto,
  })
  @Roles(...FEED_ROLES)
  @Post('token')
  async resetToken(
    @CurrentUser() current: Session,
  ): Promise<CalendarFeedTokenDto> {
    const token = await this.renew(current.id);
    const { everyone } = await this.token(current);
    return { token, everyone };
  }

  @ApiProduces('text/calendar')
  @ApiResponse({
    status: 200,
    description:
      "<token>.ics: your jobs; <token>-all.ics: everyone's, yours marked (admins). As iCalendar, for Google Calendar and the like",
  })
  @ApiResponse({ status: 404, description: 'No feed at this address' })
  @Public()
  @Get(':file')
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Cache-Control', 'private, max-age=300')
  async feed(@Param('file') file: string): Promise<string> {
    const [, token, all] = /^([\w-]+?)(-all)?\.ics$/.exec(file) ?? [];
    const [owner] = token
      ? await this.db
          .select({
            id: user.id,
            active: user.active,
            role: user.role,
            name: user.name,
          })
          .from(user)
          .where(eq(user.calendarToken, token))
      : [];
    // Also gone for someone no longer allowed to see it
    const everyone = Boolean(all);
    const allowed = everyone ? EVERYONE_ROLES : FEED_ROLES;
    if (!owner?.active || !allowed.includes(owner.role)) {
      throw new NotFoundException('No feed at this address');
    }
    const day = (offset: number) => {
      const date = new Date();
      date.setDate(date.getDate() + offset);
      return date.toISOString().slice(0, 10);
    };
    const items = await this.commissionService.feed(
      day(-WINDOW_BACK),
      day(WINDOW_AHEAD),
      everyone ? undefined : owner.id,
    );
    return toICalendar(items, {
      name: everyone
        ? 'Mi Media – alle opdrachten'
        : `Mi Media – ${owner.name}`,
      userId: owner.id,
      everyone,
      webappUrl: this.config.get('webappUrl', { infer: true }),
    });
  }

  private async renew(userId: number): Promise<string> {
    const token = newToken();
    await this.db
      .update(user)
      .set({ calendarToken: token })
      .where(eq(user.id, userId));
    return token;
  }
}
