import { Global, Module } from '@nestjs/common';
import { PromotionsModule } from '../promotions/promotions.module';
import { BillingAdminController, BillingController } from './billing.controller';
import { BillingService } from './billing.service';

@Global()
@Module({
  imports: [PromotionsModule],
  controllers: [BillingController, BillingAdminController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
