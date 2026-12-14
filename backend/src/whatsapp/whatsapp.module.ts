import { Global, Module } from '@nestjs/common';
import { WhatsappService } from './whatsapp.service';

/** Global : la garde d'authentification et les comptes en ont besoin. */
@Global()
@Module({ providers: [WhatsappService], exports: [WhatsappService] })
export class WhatsappModule {}
