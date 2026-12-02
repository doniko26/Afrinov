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

  constructor(
    config: ConfigService,
    private readonly i18n: I18nService,
  ) {
    const host = config.get<string>('mail.host');
    this.from = config.get<string>('mail.from') ?? 'AFRINOV <no-reply@afrinov.com>';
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
