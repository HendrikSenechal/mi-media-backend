import { Module } from '@nestjs/common';
import { CommissionController } from './commission.controller';
import { CalendarFeedController } from './calendar-feed.controller';
import { MyAssignmentController } from './my-assignment.controller';
import { CommissionService } from './commission.service';
import { CommissionExtractService } from './commission-extract.service';
import { CommissionAgentService } from './commission-agent.service';
import { CalendarModule } from '../calendar/calendar.module';
import { ShotOnTimeService } from './shot-on-time.service';
import { AiModule } from '../ai/ai.module';
import { LocationModule } from '../location/location.module';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [
    DrizzleModule,
    NotificationModule,
    AiModule,
    LocationModule,
    CalendarModule,
  ],
  controllers: [
    CommissionController,
    CalendarFeedController,
    MyAssignmentController,
  ],
  providers: [
    CommissionService,
    CommissionExtractService,
    CommissionAgentService,
    ShotOnTimeService,
  ],
  exports: [CommissionAgentService],
})
export class CommissionModule {}
