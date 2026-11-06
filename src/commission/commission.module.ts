import { Module } from '@nestjs/common';
import { CommissionController } from './commission.controller';
import { CalendarFeedController } from './calendar-feed.controller';
import { CommissionService } from './commission.service';
import { DrizzleModule } from '../drizzle/drizzle.module';

@Module({
  imports: [DrizzleModule],
  controllers: [CommissionController, CalendarFeedController],
  providers: [CommissionService],
})
export class CommissionModule {}
