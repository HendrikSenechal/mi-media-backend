import { Module } from '@nestjs/common';
import { StatusController } from './status.controller';
import { StatusService } from './status.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { StorageModule } from '../storage/storage.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [DrizzleModule, StorageModule, AiModule],
  controllers: [StatusController],
  providers: [StatusService],
})
export class StatusModule {}
