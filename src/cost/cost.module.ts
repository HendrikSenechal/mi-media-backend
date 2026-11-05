import { Module } from '@nestjs/common';
import { CostController } from './cost.controller';
import { CostService } from './cost.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { StorageModule } from '../storage/storage.module';

@Module({
  imports: [DrizzleModule, StorageModule],
  controllers: [CostController],
  providers: [CostService],
})
export class CostModule {}
