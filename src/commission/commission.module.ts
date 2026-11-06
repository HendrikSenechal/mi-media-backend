import { Module } from '@nestjs/common';
import { CommissionController } from './commission.controller';
import { CalendarFeedController } from './calendar-feed.controller';
import { MyAssignmentController } from './my-assignment.controller';
import { CommissionService } from './commission.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { FiscalModule } from '../fiscal/fiscal.module';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [DrizzleModule, FiscalModule, NotificationModule],
  controllers: [
    CommissionController,
    CalendarFeedController,
    MyAssignmentController,
  ],
  providers: [CommissionService],
})
export class CommissionModule {}
