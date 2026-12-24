import { Module } from '@nestjs/common';
import { ContextController } from './context.controller';
import { ContextService } from './context.service';
import { ContextAgents } from './context.agents';
import { CalendarModule } from '../calendar/calendar.module';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { ReferenceModule } from '../reference/reference.module';

@Module({
  imports: [DrizzleModule, ReferenceModule, CalendarModule],
  controllers: [ContextController],
  providers: [ContextService, ContextAgents],
  exports: [ContextService],
})
export class ContextModule {}
