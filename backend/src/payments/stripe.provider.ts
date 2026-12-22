import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const BASE = 'https://api.stripe.com/v1';

/** Devises facturées par Stripe au centime (les montants sont envoyés en centimes). */
export const STRIPE_CURRENCIES = ['EUR', 'USD', 'GBP', 'CAD', 'CHF'] as const;

export interface StripeInit {
  transactionId: string;
  amount: number;
  currency: string;
  description: string;
  successUrl: string;
  cancelUrl: string;
  /** absent pour un compte créé avec le seul numéro : Stripe le demandera sur sa page de paiement */
  customerEmail?: string;
  lang: 'fr' | 'en' | 'pt';
  expiresInMinutes?: number;
}

export interface StripeCheck {
  paid: boolean | null;
  amount: number | null;
  currency: string | null;
  method: string | null;
  message: string | null;
}

/**
 * Client Stripe Checkout (paiement par carte depuis l'étranger), sans dépendance : simple appel REST.
 * Comme pour CinetPay, on ne fait JAMAIS confiance à la notification : l'état est relu via l'API.
 */
@Injectable()
export class StripeProvider {
  private readonly logger = new Logger(StripeProvider.name);
  private readonly secretKey: string;

  constructor(config: ConfigService) {
    this.secretKey = config.get<string>('stripe.secretKey') ?? '';
  }

  get configured(): boolean {
    return Boolean(this.secretKey);
  }

  private async call(method: 'GET' | 'POST', path: string, form?: URLSearchParams): Promise<Record<string, any>> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20_000);
    try {
      const res = await fetch(`${BASE}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.secretKey}`, ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
        body: form?.toString(),
        signal: ctrl.signal,
      });
      const text = await res.text();
      let json: Record<string, any>;
      try {
        json = JSON.parse(text) as Record<string, any>;
      } catch {
        throw new Error(`Réponse Stripe illisible (HTTP ${res.status})`);
      }
      if (!res.ok) throw new Error(String(json?.error?.message ?? `HTTP ${res.status}`));
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Crée la page de paiement par carte ; renvoie son URL et l'identifiant de session. */
  async init(p: StripeInit): Promise<{ paymentUrl: string; sessionId: string }> {
    const currency = p.currency.toLowerCase();
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('success_url', p.successUrl);
    form.set('cancel_url', p.cancelUrl);
    form.set('client_reference_id', p.transactionId);
    if (p.customerEmail) form.set('customer_email', p.customerEmail);
    form.set('payment_method_types[0]', 'card');
    form.set('locale', p.lang);
    form.set('line_items[0][quantity]', '1');
    form.set('line_items[0][price_data][currency]', currency);
    form.set('line_items[0][price_data][unit_amount]', String(Math.round(p.amount * 100)));
    form.set('line_items[0][price_data][product_data][name]', p.description.slice(0, 120));
    form.set('metadata[transactionId]', p.transactionId);
    form.set('expires_at', String(Math.floor(Date.now() / 1000) + Math.min(Math.max(p.expiresInMinutes ?? 60, 30), 1440) * 60));
    const json = await this.call('POST', '/checkout/sessions', form);
    if (typeof json.url !== 'string' || typeof json.id !== 'string') throw new Error('init_failed');
    return { paymentUrl: json.url, sessionId: json.id };
  }

  /** Relit l'état réel de la session de paiement. */
  async check(sessionId: string): Promise<StripeCheck> {
    const s = await this.call('GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`);
    const paid = s.payment_status === 'paid' ? true : s.status === 'expired' ? false : null;
    const cents = typeof s.amount_total === 'number' ? s.amount_total : null;
    return {
      paid,
      amount: cents === null ? null : cents / 100,
      currency: typeof s.currency === 'string' ? s.currency.toUpperCase() : null,
      method: 'CARD',
      message: s.status === 'expired' ? 'expired' : null,
    };
  }

  /** Ferme une session de paiement abandonnée (meilleur effort : une erreur n'est pas bloquante). */
  async expire(sessionId: string): Promise<void> {
    try {
      await this.call('POST', `/checkout/sessions/${encodeURIComponent(sessionId)}/expire`, new URLSearchParams());
    } catch (e) {
      this.logger.warn(`Session ${sessionId} non fermée : ${(e as Error).message}`);
    }
  }
}
