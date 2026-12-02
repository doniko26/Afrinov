import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Envoi de SMS. Le pilote "log" affiche le message en console (développement).
 * Brancher ici un fournisseur (Orange SMS API, Twilio, Africa's Talking, Infobip…)
 * en ajoutant un pilote dans `send()`.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  private readonly driver: string;

  constructor(config: ConfigService) {
    this.driver = config.get<string>('sms.driver') ?? 'log';
  }

  async send(to: string, text: string): Promise<void> {
    switch (this.driver) {
      case 'log':
      default:
        this.logger.log(`[SMS ${this.driver}] → ${to} : ${text}`);
    }
  }
}
