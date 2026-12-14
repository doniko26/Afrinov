import { createHmac } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { safeEqual } from '../common/utils/crypto.util';
import { SettingsService } from '../settings/settings.service';

export type PhoneCheckMode = 'user_sends' | 'business_sends';

interface WhatsappConfig {
  businessNumber: string;
  phoneNumberId: string;
  token: string;
  appSecret: string;
  verifyToken: string;
  template: string;
  apiUrl: string;
}

/** Variables d'environnement nécessaires à chaque mode. */
const NEEDS: Record<PhoneCheckMode, [keyof WhatsappConfig, string][]> = {
  // gratuit : le client nous écrit ; il faut pouvoir recevoir (webhook signé) et répondre
  user_sends: [
    ['businessNumber', 'WHATSAPP_NUMBER'],
    ['phoneNumberId', 'WHATSAPP_PHONE_NUMBER_ID'],
    ['token', 'WHATSAPP_TOKEN'],
    ['appSecret', 'WHATSAPP_APP_SECRET'],
    ['verifyToken', 'WHATSAPP_VERIFY_TOKEN'],
  ],
  // payant : nous envoyons un modèle « Authentification »
  business_sends: [
    ['phoneNumberId', 'WHATSAPP_PHONE_NUMBER_ID'],
    ['token', 'WHATSAPP_TOKEN'],
    ['template', 'WHATSAPP_TEMPLATE'],
  ],
};

/** Langue du modèle d'authentification créé chez Meta. */
const TEMPLATE_LANG: Record<string, string> = { fr: 'fr', en: 'en', pt: 'pt_PT' };

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);
  private readonly cfg: WhatsappConfig;
  /** Diagnostic pour l'administration. */
  lastWebhookAt: Date | null = null;
  lastError: { at: Date; message: string } | null = null;

  constructor(
    config: ConfigService,
    private readonly settings: SettingsService,
  ) {
    this.cfg = config.get<WhatsappConfig>('whatsapp')!;
  }

  get businessNumber(): string {
    return this.cfg.businessNumber;
  }

  get phoneNumberId(): string {
    return this.cfg.phoneNumberId;
  }

  async mode(): Promise<PhoneCheckMode> {
    return (await this.settings.get<string>('account.phoneVerificationMode')) === 'business_sends' ? 'business_sends' : 'user_sends';
  }

  missing(mode: PhoneCheckMode): string[] {
    return NEEDS[mode].filter(([key]) => !this.cfg[key]).map(([, env]) => env);
  }

  /** Peut-on vérifier un numéro avec le mode choisi ? */
  async available(): Promise<boolean> {
    return this.missing(await this.mode()).length === 0;
  }

  /** Faut-il exiger la vérification ? Jamais tant que WhatsApp n'est pas configuré : personne ne reste bloqué. */
  async required(): Promise<boolean> {
    return (await this.settings.bool('account.phoneVerification')) && (await this.available());
  }

  /** Ce que l'application doit savoir sur le compte connecté (l'équipe d'administration n'est jamais bloquée). */
  async userFlags(verified: boolean, staff: boolean) {
    const available = await this.available();
    return {
      phoneVerificationAvailable: available,
      phoneVerificationRequired: !verified && !staff && available && (await this.settings.bool('account.phoneVerification')),
    };
  }

  // ---------------------------------------------------------------- réception
  checkVerifyToken(token: string): boolean {
    return Boolean(this.cfg.verifyToken) && safeEqual(token, this.cfg.verifyToken);
  }

  /** Signature Meta : sans elle, n'importe qui pourrait « prouver » n'importe quel numéro. */
  checkSignature(rawBody: Buffer | undefined, header: string | undefined): boolean {
    if (!this.cfg.appSecret || !rawBody || !header) return false;
    return safeEqual(header, `sha256=${createHmac('sha256', this.cfg.appSecret).update(rawBody).digest('hex')}`);
  }

  // ---------------------------------------------------------------- envoi
  private async send(payload: Record<string, unknown>): Promise<boolean> {
    try {
      const res = await fetch(`${this.cfg.apiUrl}/${this.cfg.phoneNumberId}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.cfg.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...payload }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
      return true;
    } catch (e) {
      this.lastError = { at: new Date(), message: (e as Error).message };
      this.logger.warn(`Envoi WhatsApp impossible : ${(e as Error).message}`);
      return false;
    }
  }

  /** Destinataire : numéro, ou identifiant WhatsApp quand le numéro n'est pas communiqué. */
  private target(to: { phone?: string; senderId?: string }): Record<string, string> {
    return to.phone ? { to: to.phone.replace(/\D/g, '') } : { recipient: to.senderId ?? '' };
  }

  /** Réponse à un message reçu (autorisée sans modèle pendant 24 h). */
  reply(to: { phone?: string; senderId?: string }, body: string): Promise<boolean> {
    if (!this.cfg.token || !this.cfg.phoneNumberId) return Promise.resolve(false);
    return this.send({ ...this.target(to), type: 'text', text: { body } });
  }

  /** Demande à l'utilisateur de partager son numéro (comptes WhatsApp avec nom d'utilisateur). */
  askContact(senderId: string, body: string): Promise<boolean> {
    return this.send({
      recipient: senderId,
      type: 'interactive',
      interactive: { type: 'request_contact_info', body: { text: body }, action: { name: 'request_contact_info' } },
    });
  }

  /** Mode payant : envoie le code avec le modèle d'authentification (bouton « Copier le code »). */
  sendCode(phone: string, code: string, locale: string): Promise<boolean> {
    return this.send({
      to: phone.replace(/\D/g, ''),
      type: 'template',
      template: {
        name: this.cfg.template,
        language: { code: TEMPLATE_LANG[locale] ?? 'fr' },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: code }] },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
        ],
      },
    });
  }
}
