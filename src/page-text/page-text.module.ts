import { Module } from '@nestjs/common';
import { PageTextController } from './page-text.controller';
import { PageTextService } from './page-text.service';
import { DrizzleModule } from '../drizzle/drizzle.module';

@Module({
  imports: [DrizzleModule],
  controllers: [PageTextController],
  providers: [PageTextService],
})
export class PageTextModule {}
