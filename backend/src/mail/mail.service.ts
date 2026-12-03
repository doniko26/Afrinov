import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';
import { I18nService, TranslateParams } from '../i18n/i18n.service';
import type { Lang } from '../common/types';
import { brandLogoPng } from './brand-logo';

export interface MailOptions {
  /** code = e-mail de code à saisir (vérification, mot de passe) ; notice = notification enrichie */
  kind?: 'code' | 'notice';
  /** type de notification (JOB_APPLICATION, ORDER…) : choisit l'icône et le conseil */
  type?: string;
  /** prénom / nom d'affichage pour la salutation */
  name?: string | null;
  /** lien du bouton « Ouvrir dans l'application » */
  ctaUrl?: string;
}

const LOGO_CID = 'afrinov-logo@afrinov';
const TYPE_ICON: Record<string, string> = {
  JOB_APPLICATION: '💼', ORDER: '🛒', DELIVERY: '🚚', MESSAGE: '💬', OFFER: '💰', REVIEW: '⭐',
  LISTING: '📢', ACCOUNT: '🔐', PROMOTION: '🚀', SAVED_SEARCH: '🔔', SYSTEM: 'ℹ️',
};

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

  async send(to: string, subject: string, text: string, lang: Lang = 'fr', opts: MailOptions = {}): Promise<void> {
    const kind = opts.kind ?? 'code';
    const footer = this.i18n.t(kind === 'notice' ? 'mail.notice.footer' : 'mail.footer', lang);
    const logo = await brandLogoPng();
    const html = this.layout({ title: subject, text, footer, lang, kind, opts, hasLogo: Boolean(logo) });
    const attachments = logo ? [{ filename: 'afrinov.png', content: logo, cid: LOGO_CID, contentDisposition: 'inline' as const }] : [];
    if (this.gmail) {
      try {
        await this.sendViaGmailApi(to, subject, `${text}\n\n${footer}`, html, attachments);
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
      await this.transporter.sendMail({ from: this.from, to, subject, text: `${text}\n\n${footer}`, html, attachments });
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
  private async sendViaGmailApi(to: string, subject: string, text: string, html: string, attachments: nodemailer.SendMailOptions['attachments'] = []): Promise<void> {
    const builder = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
    const info = (await builder.sendMail({ from: this.from, to, subject, text, html, attachments })) as unknown as { message: Buffer };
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

  private layout(a: { title: string; text: string; footer: string; lang: Lang; kind: 'code' | 'notice'; opts: MailOptions; hasLogo: boolean }): string {
    const { title, text, footer, lang, kind, opts } = a;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const t = (key: string, params?: TranslateParams) => this.i18n.t(key, lang, params);
    const NAVY = '#17306B';
    const ORANGE = '#F59A23';

    // --- en-tête : mot-symbole AFRINOV puis logo juste à sa droite
    const logo = a.hasLogo
      ? `<td valign="middle" style="padding-left:14px"><table cellpadding="0" cellspacing="0" role="presentation"><tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;border-radius:14px;padding:5px"><img src="cid:${LOGO_CID}" width="44" height="44" alt="AFRINOV" style="display:block;border:0;outline:none"></td></tr></table></td>`
      : '';
    const header = `<tr><td bgcolor="${NAVY}" style="background:${NAVY};background-image:linear-gradient(135deg,#17306B 0%,#1F4A9E 100%);padding:26px 28px 22px">
<table cellpadding="0" cellspacing="0" role="presentation"><tr>
<td valign="middle" style="font-size:28px;font-weight:800;letter-spacing:2px;color:#FFFFFF">AFRINOV</td>${logo}</tr></table>
<div style="margin-top:6px;font-size:13px;color:#C9D6F2">${esc(t('mail.notice.tagline'))}</div></td></tr>
<tr><td bgcolor="${ORANGE}" height="4" style="height:4px;line-height:4px;font-size:0;background:${ORANGE}">&nbsp;</td></tr>`;

    let content: string;
    if (kind === 'notice') {
      const icon = TYPE_ICON[opts.type ?? ''] ?? TYPE_ICON.SYSTEM;
      const tipKey = `mail.notice.tips.${opts.type ?? 'SYSTEM'}`;
      const tip = this.i18n.has(tipKey) ? t(tipKey) : '';
      const name = opts.name?.trim();
      const hello = name ? `<p style="margin:0 0 16px;color:#111827;font-size:16px">${esc(t('mail.notice.hello', { name }))}</p>` : '';
      const cta = opts.ctaUrl
        ? `<table cellpadding="0" cellspacing="0" role="presentation" style="margin:24px 0 6px"><tr><td bgcolor="${NAVY}" style="background:${NAVY};border-radius:12px">
<a href="${esc(opts.ctaUrl)}" style="display:inline-block;padding:14px 26px;color:#FFFFFF;font-size:15px;font-weight:700;text-decoration:none">${esc(t('mail.notice.cta'))} &rarr;</a></td></tr></table>
<p style="margin:0;color:#9CA3AF;font-size:12px">${esc(t('mail.notice.ctaHint'))}</p>`
        : '';
      content = `${hello}
<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#F3F6FC;border-radius:14px"><tr>
<td width="56" valign="top" style="padding:18px 0 18px 18px;font-size:30px;line-height:34px">${icon}</td>
<td style="padding:16px 18px 16px 8px"><div style="color:${NAVY};font-size:18px;font-weight:800;line-height:1.3">${esc(title)}</div>
<div style="margin-top:6px;color:#1F2937;font-size:15px;line-height:1.6">${esc(text)}</div></td></tr></table>
${tip ? `<p style="margin:20px 0 0;color:#4B5563;font-size:14px;line-height:1.7">${esc(tip)}</p>` : ''}
${cta}
<p style="margin:22px 0 0;padding-top:14px;border-top:1px solid #E5E7EB;color:#6B7280;font-size:12px;line-height:1.6">🔒 ${esc(t('mail.notice.security'))}</p>`;
    } else {
      // e-mail de code : le code de 6 chiffres est mis en évidence dans un encadré
      const parts = esc(text).split(/\b(\d{6})\b/);
      const code = parts[1];
      const message = esc(text); // le code reste dans la phrase (texte brut) et apparaît aussi dans l'encadré
      content = `<h2 style="margin:0 0 12px;color:${NAVY};font-size:20px">${esc(title)}</h2>
<p style="margin:0 0 18px;color:#374151;font-size:15px;line-height:1.6">${message}</p>
${code ? `<div style="text-align:center;margin:0 0 14px"><span style="display:inline-block;padding:14px 26px;background:#F3F6FC;border:2px dashed ${ORANGE};border-radius:14px;font-size:32px;font-weight:800;letter-spacing:8px;color:${NAVY}">${code}</span></div>
<p style="margin:0;text-align:center;color:#6B7280;font-size:13px">${esc(t('mail.notice.codeHint'))}</p>` : ''}`;
    }

    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"></head>
<body style="margin:0;background:#EEF2F8;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr><td align="center" style="padding:24px 12px">
<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;background:#FFFFFF;border-radius:20px;overflow:hidden;box-shadow:0 8px 30px rgba(23,48,107,.12)">
${header}
<tr><td style="padding:28px">${content}</td></tr>
<tr><td bgcolor="#F9FAFB" style="padding:18px 28px;background:#F9FAFB;color:#6B7280;font-size:12px;line-height:1.6">${esc(footer)}<br><span style="color:#9CA3AF">© AFRINOV</span></td></tr>
</table></td></tr></table></body></html>`;
  }
}
