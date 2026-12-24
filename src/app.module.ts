import { Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './health/health.controller';
import configuration from './config/configuration';
import { LoggerMiddleware } from './lib/logger.middleware';
import { DrizzleModule } from './drizzle/drizzle.module';
import { StorageModule } from './storage/storage.module';
import { MediaModule } from './media/media.module';
import { AuthModule } from './auth/auth.module';
import { SessionModule } from './session/session.module';
import { UserModule } from './user/user.module';
import { PageModule } from './page/page.module';
import { PageTextModule } from './page-text/page-text.module';
import { PageListModule } from './page-list/page-list.module';
import { ChecklistModule } from './checklist/checklist.module';
import { BacoModule } from './baco/baco.module';
import { AiModule } from './ai/ai.module';
import { StatusModule } from './status/status.module';
import { ClientModule } from './client/client.module';
import { RequestModule } from './request/request.module';
import { LocationModule } from './location/location.module';
import { CommissionModule } from './commission/commission.module';
import { NotificationModule } from './notification/notification.module';
import { SocialModule } from './social/social.module';
import { CalendarModule } from './calendar/calendar.module';
import { ContextModule } from './context/context.module';
import { ReferenceModule } from './reference/reference.module';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth/guards/auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      load: [configuration],
      isGlobal: true,
      // The env file is picked by the start script (--env-file .env or .env.dev)
      ignoreEnvFile: true,
    }),
    DrizzleModule,
    StorageModule,
    MediaModule,
    AuthModule,
    SessionModule,
    UserModule,
    PageModule,
    PageTextModule,
    PageListModule,
    ChecklistModule,
    BacoModule,
    NotificationModule,
    AiModule,
    StatusModule,
    ClientModule,
    RequestModule,
    LocationModule,
    CommissionModule,
    SocialModule,
    CalendarModule,
    ContextModule,
    ReferenceModule,
  ],
  controllers: [AppController, HealthController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(LoggerMiddleware).forRoutes('*path');
  }
}
