import { Global, Module } from '@nestjs/common';
import { CinetPayProvider } from './cinetpay.provider';
import { PaymentsAdminController, PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { StripeProvider } from './stripe.provider';

@Global()
@Module({
  controllers: [PaymentsController, PaymentsAdminController],
  providers: [CinetPayProvider, StripeProvider, PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
