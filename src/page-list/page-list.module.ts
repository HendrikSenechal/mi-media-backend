import { Module } from '@nestjs/common';
import { PageListController } from './page-list.controller';
import { PageListService } from './page-list.service';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { PageModule } from '../page/page.module';

@Module({
  imports: [DrizzleModule, PageModule],
  controllers: [PageListController],
  providers: [PageListService],
})
export class PageListModule {}
