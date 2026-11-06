import { Module } from '@nestjs/common';
import { CommissionController } from './commission.controller';
import { CalendarFeedController } from './calendar-feed.controller';
import { CommissionService } from './commission.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { FiscalModule } from '../fiscal/fiscal.module';

@Module({
  imports: [DrizzleModule, FiscalModule],
  controllers: [CommissionController, CalendarFeedController],
  providers: [CommissionService],
})
export class CommissionModule {}
