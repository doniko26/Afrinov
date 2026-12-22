import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { I18nService, TranslateParams } from '../i18n/i18n.service';
import type { Lang } from '../common/types';
import { isPlaceholderEmail } from '../common/utils/pin.util';
import { brandLogoPng } from './brand-logo';
import { BrevoProvider, GmailConfig, GmailProvider, MailProblem, MailProvider, MailProviderError, OutgoingMail, ProviderName, ResendProvider, SmtpConfig, SmtpProvider } from './mail.providers';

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

const LOGO_CID = 'ardo-logo@ardo';
const TYPE_ICON: Record<string, string> = {
  JOB_APPLICATION: '💼', ORDER: '🛒', DELIVERY: '🚚', MESSAGE: '💬', OFFER: '💰', REVIEW: '⭐',
  LISTING: '📢', ACCOUNT: '🔐', PROMOTION: '🚀', SAVED_SEARCH: '🔔', SYSTEM: 'ℹ️',
};

export interface MailResult {
  ok: boolean;
  /** service qui a réellement envoyé ; « console » = développement sans service configuré */
  provider: ProviderName | 'console' | null;
  error?: string;
  problem?: MailProblem;
}

export interface ProviderStatus {
  name: ProviderName;
  from: string;
  ok: boolean;
  error?: string;
  problem?: MailProblem;
}

export interface MailStatus {
  ready: boolean;
  providers: ProviderStatus[];
  lastSuccessAt: string | null;
  lastFailure: { at: string; provider: ProviderName | null; error: string; problem: MailProblem } | null;
}

/** Explication en clair, écrite dans les journaux du serveur. */
const HINTS: Record<MailProblem, string> = {
  gmail_token_expired: 'GMAIL_REFRESH_TOKEN expiré ou révoqué : passez l’écran de consentement Google « En production » puis générez un nouveau jeton.',
  gmail_client_invalid: 'GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET incorrects.',
  gmail_api_disabled: 'Activez l’API Gmail dans le projet Google Cloud.',
  gmail_scope: 'Le jeton n’a pas l’autorisation gmail.send : générez-en un nouveau.',
  resend_key_invalid: 'RESEND_API_KEY refusée : créez une nouvelle clé dans Resend > API keys.',
  resend_domain_unverified: 'Le domaine de MAIL_FROM n’est pas vérifié dans Resend > Domains (occaz.sarl).',
  brevo_key_invalid: 'BREVO_API_KEY refusée (vérifiez aussi Brevo > Security > Authorised IPs).',
  brevo_sender_unverified: 'Validez l’adresse d’expédition dans Brevo > Senders.',
  smtp_blocked: 'Connexion SMTP impossible : Render gratuit bloque le SMTP, utilisez Gmail ou Brevo.',
  quota: 'Quota d’envoi atteint pour le moment.',
  unknown: 'Consultez le message d’erreur ci-dessus.',
};

const CHECK_TTL_OK = 5 * 60_000;
const CHECK_TTL_KO = 30_000;

@Injectable()
export class MailService implements OnApplicationBootstrap {
  private readonly logger = new Logger(MailService.name);
  private readonly providers: MailProvider[] = [];
  private readonly production: boolean;
  private readonly checks = new Map<ProviderName, { at: number; status: ProviderStatus }>();
  private lastSuccessAt: string | null = null;
  private lastFailure: MailStatus['lastFailure'] = null;

  constructor(
    config: ConfigService,
    private readonly i18n: I18nService,
  ) {
    // Render définit toujours RENDER : sans service configuré, on ne fait pas semblant d'avoir envoyé
    this.production = config.get<string>('env') === 'production' || Boolean(process.env.RENDER);
    const from = config.get<string>('mail.from') ?? 'Occa’Z Market <no-reply@afrinov.com>';
    const resendKey = config.get<string>('mail.resendApiKey');
    if (resendKey) this.providers.push(new ResendProvider(resendKey, from));
    const gmail = config.get<GmailConfig>('mail.gmail');
    if (gmail?.clientId && gmail.clientSecret && gmail.refreshToken) this.providers.push(new GmailProvider(gmail, from));
    const brevo = config.get<{ apiKey: string; sender: string }>('mail.brevo');
    if (brevo?.apiKey && brevo.sender) this.providers.push(new BrevoProvider(brevo.apiKey, brevo.sender));
    const host = config.get<string>('mail.host');
    if (host) {
      const smtp: SmtpConfig = {
        host,
        port: config.get<number>('mail.port') ?? 587,
        secure: config.get<boolean>('mail.secure') ?? false,
        user: config.get<string>('mail.user') ?? '',
        pass: config.get<string>('mail.pass') ?? '',
      };
      this.providers.push(new SmtpProvider(smtp, from));
    }
  }

  /** Au démarrage : le journal Render dit tout de suite si les e-mails partiront (sans bloquer le démarrage). */
  onApplicationBootstrap(): void {
    if (!this.providers.length) {
      const message = 'Aucun service d’envoi configuré (RESEND_API_KEY, GMAIL_*, BREVO_API_KEY ou SMTP_HOST).';
      if (this.production) this.logger.error(`E-mails : ${message} Aucun code ne sera envoyé.`);
      else this.logger.log(`E-mails : ${message} Les e-mails s’affichent dans la console.`);
      return;
    }
    void this.status(true).then((s) => {
      for (const p of s.providers) {
        if (p.ok) this.logger.log(`E-mails : ${p.name} prêt (${p.from})`);
        else this.logger.error(`E-mails : ${p.name} INDISPONIBLE — ${p.error} → ${HINTS[p.problem ?? 'unknown']}`);
      }
    });
  }

  /** État des services d'envoi (identifiants vérifiés, résultat mis en cache). */
  async status(force = false): Promise<MailStatus> {
    const providers = await Promise.all(this.providers.map((p) => this.checkProvider(p, force)));
    const ready = this.providers.length ? providers.some((p) => p.ok) : !this.production;
    return { ready, providers, lastSuccessAt: this.lastSuccessAt, lastFailure: this.lastFailure };
  }

  private async checkProvider(p: MailProvider, force: boolean): Promise<ProviderStatus> {
    const cached = this.checks.get(p.name);
    if (!force && cached && Date.now() - cached.at < (cached.status.ok ? CHECK_TTL_OK : CHECK_TTL_KO)) return cached.status;
    let status: ProviderStatus = { name: p.name, from: p.from, ok: true };
    try {
      await p.check();
    } catch (e) {
      status = { ...status, ok: false, error: (e as Error).message, problem: (e as MailProviderError).problem ?? 'unknown' };
    }
    this.checks.set(p.name, { at: Date.now(), status });
    return status;
  }

  /** Envoie un e-mail à partir d'un modèle i18n (mail.<template>.subject / body). */
  async sendTemplate(to: string, lang: Lang, template: string, params: TranslateParams = {}): Promise<MailResult> {
    const subject = this.i18n.t(`mail.${template}.subject`, lang, params);
    const body = this.i18n.t(`mail.${template}.body`, lang, params);
    return this.send(to, subject, body, lang);
  }

  /** Ne lève jamais : le résultat dit si l'e-mail est parti, à l'appelant de réagir. */
  async send(to: string, subject: string, text: string, lang: Lang = 'fr', opts: MailOptions = {}): Promise<MailResult> {
    // compte créé avec le seul numéro : pas de boîte à laquelle écrire (et rien à signaler comme panne)
    if (isPlaceholderEmail(to)) return { ok: false, provider: null, error: 'adresse de remplacement (compte sans e-mail)' };
    if (!this.providers.length) {
      if (!this.production) {
        this.logger.log(`[DEV e-mail] → ${to} | ${subject} | ${text}`);
        return { ok: true, provider: 'console' };
      }
      return this.failure(null, to, 'aucun service d’envoi configuré', 'unknown');
    }
    const kind = opts.kind ?? 'code';
    const footer = this.i18n.t(kind === 'notice' ? 'mail.notice.footer' : 'mail.footer', lang);
    const logo = await brandLogoPng();
    const page = { title: subject, text, footer, lang, kind, opts };
    const mail: OutgoingMail = {
      to,
      subject,
      text: `${text}\n\n${footer}`,
      html: this.layout({ ...page, hasLogo: Boolean(logo) }),
      htmlNoImage: this.layout({ ...page, hasLogo: false }),
      attachments: logo ? [{ filename: 'ardo.png', content: logo, cid: LOGO_CID, contentDisposition: 'inline' as const }] : [],
    };

    let last: MailResult = { ok: false, provider: null };
    for (const provider of this.providers) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          await provider.send(mail);
          this.lastSuccessAt = new Date().toISOString();
          this.checks.set(provider.name, { at: Date.now(), status: { name: provider.name, from: provider.from, ok: true } });
          return { ok: true, provider: provider.name };
        } catch (e) {
          const problem = (e as MailProviderError).problem ?? 'unknown';
          last = this.failure(provider.name, to, (e as Error).message, problem);
          if (!(e as MailProviderError).transient) break; // erreur de configuration : inutile de réessayer
          if (attempt === 1) await new Promise((r) => setTimeout(r, 600));
        }
      }
    }
    return last;
  }

  private failure(provider: ProviderName | null, to: string, error: string, problem: MailProblem): MailResult {
    this.logger.error(`Échec d’envoi${provider ? ` (${provider})` : ''} à ${to} : ${error} → ${HINTS[problem]}`);
    this.lastFailure = { at: new Date().toISOString(), provider, error, problem };
    return { ok: false, provider, error, problem };
  }

  private layout(a: { title: string; text: string; footer: string; lang: Lang; kind: 'code' | 'notice'; opts: MailOptions; hasLogo: boolean }): string {
    const { title, text, footer, lang, kind, opts } = a;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const t = (key: string, params?: TranslateParams) => this.i18n.t(key, lang, params);
    const NAVY = '#17306B';
    const ORANGE = '#F59A23';

    // --- en-tête : mot-symbole Occa’Z Market puis logo juste à sa droite
    const logo = a.hasLogo
      ? `<td valign="middle" style="padding-left:14px"><table cellpadding="0" cellspacing="0" role="presentation"><tr><td bgcolor="#FFFFFF" style="background:#FFFFFF;border-radius:14px;padding:5px"><img src="cid:${LOGO_CID}" width="44" height="44" alt="Occa’Z Market" style="display:block;border:0;outline:none"></td></tr></table></td>`
      : '';
    const header = `<tr><td bgcolor="${NAVY}" style="background:${NAVY};background-image:linear-gradient(135deg,#17306B 0%,#1F4A9E 100%);padding:26px 28px 22px">
<table cellpadding="0" cellspacing="0" role="presentation"><tr>
<td valign="middle" style="font-size:28px;font-weight:800;letter-spacing:2px;color:#FFFFFF">Occa’Z Market</td>${logo}</tr></table>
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
<tr><td bgcolor="#F9FAFB" style="padding:18px 28px;background:#F9FAFB;color:#6B7280;font-size:12px;line-height:1.6">${esc(footer)}<br><span style="color:#9CA3AF">© Occa’Z Market</span></td></tr>
</table></td></tr></table></body></html>`;
  }
}
