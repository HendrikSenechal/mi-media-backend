import { Module } from '@nestjs/common';
import { CostController } from './cost.controller';
import { CostService } from './cost.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { StorageModule } from '../storage/storage.module';
import { FiscalModule } from '../fiscal/fiscal.module';

@Module({
  imports: [DrizzleModule, StorageModule, FiscalModule],
  controllers: [CostController],
  providers: [CostService],
})
export class CostModule {}
