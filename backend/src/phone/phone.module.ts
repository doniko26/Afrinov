import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { PhoneController } from './phone.controller';
import { PhoneAuthController } from './phone-auth.controller';
import { PhoneAuthService } from './phone-auth.service';
import { PhoneChallengeService } from './phone-challenge.service';
import { PhoneService } from './phone.service';
import { WhatsappWebhookController } from './whatsapp-webhook.controller';

@Module({
  imports: [UsersModule],
  controllers: [PhoneController, PhoneAuthController, WhatsappWebhookController],
  providers: [PhoneService, PhoneChallengeService, PhoneAuthService],
})
export class PhoneModule {}
