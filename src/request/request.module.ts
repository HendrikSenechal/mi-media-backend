import { Module } from '@nestjs/common';
import { RequestController } from './request.controller';
import { RequestService } from './request.service';
import { CommissionModule } from '../commission/commission.module';
import { DrizzleModule } from '../drizzle/drizzle.module';

@Module({
  imports: [DrizzleModule, CommissionModule],
  controllers: [RequestController],
  providers: [RequestService],
})
export class RequestModule {}
