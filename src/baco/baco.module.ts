import { Module } from '@nestjs/common';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { BacoController } from './baco.controller';
import { BacoService } from './baco.service';

@Module({
  imports: [DrizzleModule],
  controllers: [BacoController],
  providers: [BacoService],
})
export class BacoModule {}
