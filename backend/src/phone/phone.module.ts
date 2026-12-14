import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { PhoneController } from './phone.controller';
import { PhoneService } from './phone.service';
import { WhatsappWebhookController } from './whatsapp-webhook.controller';

@Module({ imports: [UsersModule], controllers: [PhoneController, WhatsappWebhookController], providers: [PhoneService] })
export class PhoneModule {}
