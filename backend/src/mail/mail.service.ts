import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';
import { I18nService, TranslateParams } from '../i18n/i18n.service';
import type { Lang } from '../common/types';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;
  private readonly gmail: { clientId: string; clientSecret: string; refreshToken: string; user: string } | null;
  private accessToken = { value: '', expiresAt: 0 };

  constructor(
    config: ConfigService,
    private readonly i18n: I18nService,
  ) {
    const host = config.get<string>('mail.host');
    const g = config.get<{ clientId: string; clientSecret: string; refreshToken: string; user: string }>('mail.gmail');
    this.gmail = g?.clientId && g.clientSecret && g.refreshToken ? g : null;
    // Avec Gmail, l'expéditeur est toujours l'adresse Gmail authentifiée (Google réécrit sinon le champ From)
    this.from = this.gmail?.user ? `AFRINOV <${this.gmail.user}>` : (config.get<string>('mail.from') ?? 'AFRINOV <no-reply@afrinov.com>');
    this.transporter = host
      ? nodemailer.createTransport({
          host,
          port: config.get<number>('mail.port'),
          secure: config.get<boolean>('mail.secure'),
          auth: config.get<string>('mail.user')
            ? { user: config.get<string>('mail.user'), pass: config.get<string>('mail.pass') }
            : undefined,
        })
      : null;
  }

  /** Envoie un e-mail à partir d'un modèle i18n (mail.<template>.subject / body). */
  async sendTemplate(to: string, lang: Lang, template: string, params: TranslateParams = {}): Promise<void> {
    const subject = this.i18n.t(`mail.${template}.subject`, lang, params);
    const body = this.i18n.t(`mail.${template}.body`, lang, params);
    await this.send(to, subject, body, lang);
  }

  async send(to: string, subject: string, text: string, lang: Lang = 'fr'): Promise<void> {
    const footer = this.i18n.t('mail.footer', lang);
    const html = this.layout(subject, text, footer);
    if (this.gmail) {
      try {
        await this.sendViaGmailApi(to, subject, `${text}\n\n${footer}`, html);
      } catch (e) {
        this.logger.error(`Échec d'envoi Gmail à ${to} : ${(e as Error).message}`);
      }
      return;
    }
    if (!this.transporter) {
      this.logger.log(`[DEV e-mail] → ${to} | ${subject} | ${text}`);
      return;
    }
    try {
      await this.transporter.sendMail({ from: this.from, to, subject, text: `${text}\n\n${footer}`, html });
    } catch (e) {
      this.logger.error(`Échec d'envoi e-mail à ${to} : ${(e as Error).message}`);
    }
  }

  private async getAccessToken(): Promise<string> {
    if (this.accessToken.value && Date.now() < this.accessToken.expiresAt - 60_000) return this.accessToken.value;
    const g = this.gmail!;
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: g.clientId, client_secret: g.clientSecret, refresh_token: g.refreshToken, grant_type: 'refresh_token' }),
    });
    const json = (await res.json()) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
    if (!res.ok || !json.access_token) throw new Error(`OAuth Google : ${json.error ?? res.status} ${json.error_description ?? ''}`.trim());
    this.accessToken = { value: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
    return json.access_token;
  }

  /** Construit le message MIME avec nodemailer (sans l'envoyer) puis le poste à l'API Gmail en HTTPS. */
  private async sendViaGmailApi(to: string, subject: string, text: string, html: string): Promise<void> {
    const builder = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
    const info = (await builder.sendMail({ from: this.from, to, subject, text, html })) as unknown as { message: Buffer };
    const raw = info.message.toString('base64url');
    const post = async (token: string) =>
      fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw }),
      });
    let res = await post(await this.getAccessToken());
    if (res.status === 401) {
      this.accessToken = { value: '', expiresAt: 0 };
      res = await post(await this.getAccessToken());
    }
    if (!res.ok) throw new Error(`Gmail API ${res.status} ${(await res.text()).slice(0, 200)}`);
  }

  private layout(title: string, text: string, footer: string): string {
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const highlighted = esc(text).replace(/\b(\d{6})\b/g, '<strong style="font-size:28px;letter-spacing:6px;color:#0F766E">$1</strong>');
    return `<!doctype html><html><body style="margin:0;background:#F4F6F8;font-family:Segoe UI,Roboto,Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table width="100%" style="max-width:520px;background:#fff;border-radius:18px;overflow:hidden">
<tr><td style="background:linear-gradient(135deg,#0F766E,#F59E0B);padding:22px 24px;color:#fff;font-size:22px;font-weight:700">AFRINOV</td></tr>
<tr><td style="padding:24px"><h2 style="margin:0 0 12px;color:#111827;font-size:18px">${esc(title)}</h2>
<p style="color:#374151;font-size:15px;line-height:1.6">${highlighted}</p></td></tr>
<tr><td style="padding:16px 24px;background:#F9FAFB;color:#6B7280;font-size:12px">${esc(footer)}</td></tr>
</table></td></tr></table></body></html>`;
  }
}
