import { Module } from '@nestjs/common';
import { CommissionController } from './commission.controller';
import { CalendarFeedController } from './calendar-feed.controller';
import { MyAssignmentController } from './my-assignment.controller';
import { CommissionService } from './commission.service';
import { CommissionExtractService } from './commission-extract.service';
import { ShotOnTimeService } from './shot-on-time.service';
import { AiModule } from '../ai/ai.module';
import { LocationModule } from '../location/location.module';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { FiscalModule } from '../fiscal/fiscal.module';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [
    DrizzleModule,
    FiscalModule,
    NotificationModule,
    AiModule,
    LocationModule,
  ],
  controllers: [
    CommissionController,
    CalendarFeedController,
    MyAssignmentController,
  ],
  providers: [CommissionService, CommissionExtractService, ShotOnTimeService],
})
export class CommissionModule {}
