/**
 * Services d'envoi d'e-mails. Chacun sait « vérifier » ses identifiants (sans rien envoyer) et « envoyer ».
 * MailService les essaie dans l'ordre : Resend → Gmail → Brevo → SMTP, et passe au suivant en cas d'échec.
 */
import nodemailer, { SendMailOptions, Transporter } from 'nodemailer';

export type ProviderName = 'resend' | 'gmail' | 'brevo' | 'smtp';

/** Cause reconnue d'un échec : traduite dans l'administration web. */
export type MailProblem =
  | 'gmail_token_expired'
  | 'gmail_client_invalid'
  | 'gmail_api_disabled'
  | 'gmail_scope'
  | 'resend_key_invalid'
  | 'resend_domain_unverified'
  | 'brevo_key_invalid'
  | 'brevo_sender_unverified'
  | 'smtp_blocked'
  | 'quota'
  | 'unknown';

export class MailProviderError extends Error {
  constructor(
    message: string,
    readonly problem: MailProblem = 'unknown',
    /** vrai = panne passagère : un second essai a du sens */
    readonly transient = false,
  ) {
    super(message);
  }
}

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** variante sans image intégrée (services qui ne gèrent pas les images « cid: ») */
  htmlNoImage: string;
  attachments: SendMailOptions['attachments'];
}

export interface MailProvider {
  readonly name: ProviderName;
  readonly from: string;
  /** vérifie les identifiants sans envoyer d'e-mail ; lève MailProviderError */
  check(): Promise<void>;
  send(mail: OutgoingMail): Promise<void>;
}

const TIMEOUT_MS = 8_000;

async function http(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new MailProviderError(`réseau : ${(e as Error).message}`, 'unknown', true);
  }
}

const isTransient = (status: number) => status === 429 || status >= 500;

// ------------------------------------------------------------------ Resend (API HTTPS, domaine occaz.sarl vérifié)
export class ResendProvider implements MailProvider {
  readonly name = 'resend' as const;

  constructor(
    private readonly apiKey: string,
    readonly from: string,
  ) {}

  private async fail(res: Response): Promise<never> {
    const body = (await res.text().catch(() => '')).slice(0, 300);
    const problem: MailProblem =
      res.status === 401 || res.status === 403
        ? /restricted_api_key/i.test(body) ? 'unknown' : 'resend_key_invalid'
        : res.status === 429
          ? 'quota'
          : res.status === 422 && /domain|verif/i.test(body)
            ? 'resend_domain_unverified'
            : 'unknown';
    throw new MailProviderError(`Resend ${res.status} ${body}`, problem, isTransient(res.status));
  }

  /** Une clé « envoi seulement » ne peut pas lister les domaines : son refus « restricted » prouve que la clé est valide. */
  async check(): Promise<void> {
    const res = await http('https://api.resend.com/domains', { headers: { Authorization: `Bearer ${this.apiKey}`, Accept: 'application/json' } });
    if (res.ok) return;
    const body = (await res.clone().text().catch(() => '')).slice(0, 300);
    if ((res.status === 401 || res.status === 403) && /restricted_api_key/i.test(body)) return;
    await this.fail(res);
  }

  async send(mail: OutgoingMail): Promise<void> {
    const res = await http('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ from: this.from, to: [mail.to], subject: mail.subject, text: mail.text, html: mail.htmlNoImage }),
    });
    if (!res.ok) await this.fail(res);
  }
}

// ------------------------------------------------------------------ Gmail (API HTTPS)
export interface GmailConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  user: string;
}

export class GmailProvider implements MailProvider {
  readonly name = 'gmail' as const;
  readonly from: string;
  private token = { value: '', expiresAt: 0 };

  constructor(
    private readonly cfg: GmailConfig,
    fallbackFrom: string,
  ) {
    // Google réécrit le champ From : autant utiliser directement l'adresse authentifiée
    this.from = cfg.user ? `Occa’Z Market <${cfg.user}>` : fallbackFrom;
  }

  /** Jeton d'accès (1 h) renouvelé automatiquement à partir du jeton d'actualisation. */
  private async accessToken(force = false): Promise<string> {
    if (!force && this.token.value && Date.now() < this.token.expiresAt - 60_000) return this.token.value;
    const res = await http('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.cfg.clientId,
        client_secret: this.cfg.clientSecret,
        refresh_token: this.cfg.refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
    if (!res.ok || !json.access_token) {
      const problem: MailProblem =
        json.error === 'invalid_grant' ? 'gmail_token_expired' : json.error === 'invalid_client' || json.error === 'unauthorized_client' ? 'gmail_client_invalid' : 'unknown';
      throw new MailProviderError(`OAuth Google : ${json.error ?? res.status} ${json.error_description ?? ''}`.trim(), problem, isTransient(res.status));
    }
    this.token = { value: json.access_token, expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000 };
    return json.access_token;
  }

  async check(): Promise<void> {
    await this.accessToken(true);
  }

  async send(mail: OutgoingMail): Promise<void> {
    const builder = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
    const info = (await builder.sendMail({
      from: this.from,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      attachments: mail.attachments,
    })) as unknown as { message: Buffer };
    const raw = info.message.toString('base64url');
    const post = (token: string) =>
      http('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw }),
      });
    let res = await post(await this.accessToken());
    if (res.status === 401) res = await post(await this.accessToken(true));
    if (res.ok) return;
    const body = (await res.text().catch(() => '')).slice(0, 300);
    const problem: MailProblem = /insufficient.*scope/i.test(body)
      ? 'gmail_scope'
      : /has not been used|is disabled|accessNotConfigured/i.test(body)
        ? 'gmail_api_disabled'
        : res.status === 429 || /rateLimit|quota/i.test(body)
          ? 'quota'
          : 'unknown';
    throw new MailProviderError(`Gmail API ${res.status} ${body}`, problem, isTransient(res.status));
  }
}

// ------------------------------------------------------------------ Brevo (API HTTPS, clé sans expiration)
export class BrevoProvider implements MailProvider {
  readonly name = 'brevo' as const;
  readonly from: string;

  constructor(
    private readonly apiKey: string,
    private readonly sender: string,
  ) {
    this.from = `Occa’Z Market <${sender}>`;
  }

  private async fail(res: Response): Promise<never> {
    const body = (await res.text().catch(() => '')).slice(0, 300);
    const problem: MailProblem = res.status === 401 ? 'brevo_key_invalid' : res.status === 429 || res.status === 402 ? 'quota' : /sender/i.test(body) ? 'brevo_sender_unverified' : 'unknown';
    throw new MailProviderError(`Brevo ${res.status} ${body}`, problem, isTransient(res.status));
  }

  async check(): Promise<void> {
    const res = await http('https://api.brevo.com/v3/senders', { headers: { 'api-key': this.apiKey, Accept: 'application/json' } });
    if (!res.ok) await this.fail(res);
    const json = (await res.json().catch(() => ({}))) as { senders?: { email: string; active: boolean }[] };
    const ok = json.senders?.some((s) => s.active && s.email.toLowerCase() === this.sender.toLowerCase());
    if (!ok) throw new MailProviderError(`Brevo : l'expéditeur ${this.sender} n'est pas validé`, 'brevo_sender_unverified');
  }

  async send(mail: OutgoingMail): Promise<void> {
    const res = await http('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': this.apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'Occa’Z Market', email: this.sender },
        to: [{ email: mail.to }],
        subject: mail.subject,
        textContent: mail.text,
        htmlContent: mail.htmlNoImage,
      }),
    });
    if (!res.ok) await this.fail(res);
  }
}

// ------------------------------------------------------------------ SMTP (serveur payant ou développement)
export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}

export class SmtpProvider implements MailProvider {
  readonly name = 'smtp' as const;
  private readonly transporter: Transporter;

  constructor(
    cfg: SmtpConfig,
    readonly from: string,
  ) {
    this.transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    });
  }

  private wrap(e: unknown): never {
    const err = e as Error & { code?: string };
    const blocked = err.code === 'ETIMEDOUT' || err.code === 'ESOCKET' || /timeout/i.test(err.message);
    throw new MailProviderError(`SMTP : ${err.message}`, blocked ? 'smtp_blocked' : 'unknown');
  }

  async check(): Promise<void> {
    await this.transporter.verify().catch((e) => this.wrap(e));
  }

  async send(mail: OutgoingMail): Promise<void> {
    await this.transporter
      .sendMail({ from: this.from, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html, attachments: mail.attachments })
      .catch((e) => this.wrap(e));
  }
}
