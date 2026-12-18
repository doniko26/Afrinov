import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import configuration from './config/configuration';
import { validateEnv } from './config/env.validation';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { HttpThrottlerGuard } from './common/guards/http-throttler.guard';
import { PrismaModule } from './prisma/prisma.module';
import { I18nModule } from './i18n/i18n.module';
import { SettingsModule } from './settings/settings.module';
import { AuditModule } from './audit/audit.module';
import { MailModule } from './mail/mail.module';
import { SmsModule } from './sms/sms.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { PhoneModule } from './phone/phone.module';
import { StorageModule } from './storage/storage.module';
import { CurrenciesModule } from './currencies/currencies.module';
import { GeoModule } from './geo/geo.module';
import { RealtimeModule } from './realtime/realtime.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CategoriesModule } from './categories/categories.module';
import { ModerationModule } from './moderation/moderation.module';
import { ListingsModule } from './listings/listings.module';
import { RentalsModule } from './rentals/rentals.module';
import { GoBridgeModule } from './go-bridge/go-bridge.module';
import { MessagingModule } from './messaging/messaging.module';
import { OrdersModule } from './orders/orders.module';
import { DeliveriesModule } from './deliveries/deliveries.module';
import { ReviewsModule } from './reviews/reviews.module';
import { ReportsModule } from './reports/reports.module';
import { JobsModule } from './jobs/jobs.module';
import { ProsModule } from './pros/pros.module';
import { PromotionsModule } from './promotions/promotions.module';
import { BillingModule } from './billing/billing.module';
import { AdsModule } from './ads/ads.module';
import { PacksModule } from './packs/packs.module';
import { PaymentsModule } from './payments/payments.module';
import { GrowthModule } from './growth/growth.module';
import { StatsModule } from './stats/stats.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { NudgesModule } from './nudges/nudges.module';
import { VerificationModule } from './verification/verification.module';
import { AdminModule } from './admin/admin.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration], validate: validateEnv, cache: true }),
    // anti-abus global : 120 requêtes / minute / IP (des limites plus strictes sont posées sur l'auth, les messages…)
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    ScheduleModule.forRoot(),
    // socle (modules globaux)
    PrismaModule,
    I18nModule,
    SettingsModule,
    AuditModule,
    MailModule,
    SmsModule,
    WhatsappModule,
    StorageModule,
    CurrenciesModule,
    GeoModule,
    RealtimeModule,
    NotificationsModule,
    AuthModule,
    CategoriesModule,
    ModerationModule,
    PaymentsModule,
    PacksModule,
    GrowthModule,
    AnalyticsModule,
    StatsModule,
    NudgesModule,
    VerificationModule,
    BillingModule,
    // métier
    UsersModule,
    PhoneModule,
    ListingsModule,
    RentalsModule,
    GoBridgeModule,
    MessagingModule,
    OrdersModule,
    DeliveriesModule,
    ReviewsModule,
    ReportsModule,
    JobsModule,
    ProsModule,
    PromotionsModule,
    AdsModule,
    AdminModule,
    SchedulerModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: HttpThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    },
  ],
})
export class AppModule {}
