import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const BASE = 'https://api-checkout.cinetpay.com/v2';

/** Devises acceptées par CinetPay. */
export const CINETPAY_CURRENCIES = ['XOF', 'XAF', 'CDF', 'GNF', 'USD'] as const;

export interface CinetPayInit {
  transactionId: string;
  amount: number;
  currency: string;
  description: string;
  notifyUrl: string;
  returnUrl: string;
  lang: 'fr' | 'en';
  /** Canaux proposés sur la page de paiement (défaut : tous). */
  channels?: 'ALL' | 'MOBILE_MONEY' | 'CREDIT_CARD';
  customer: { name: string; surname: string; email: string; phone?: string; country: string; city: string };
}

export interface CinetPayCheck {
  /** true = argent reçu ; false = refusé ; null = encore en attente / inconnu */
  paid: boolean | null;
  amount: number | null;
  currency: string | null;
  method: string | null;
  message: string | null;
}

/**
 * Client CinetPay (https://docs.cinetpay.com). On ne fait JAMAIS confiance à la notification reçue :
 * l'état d'un paiement est toujours relu auprès de CinetPay (`/payment/check`) avant d'activer quoi que ce soit.
 */
@Injectable()
export class CinetPayProvider {
  private readonly logger = new Logger(CinetPayProvider.name);
  private readonly apiKey: string;
  private readonly siteId: string;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('cinetpay.apiKey') ?? '';
    this.siteId = config.get<string>('cinetpay.siteId') ?? '';
  }

  get configured(): boolean {
    return Boolean(this.apiKey && this.siteId);
  }

  private async post(path: string, body: Record<string, unknown>): Promise<Record<string, any>> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20_000);
    try {
      const res = await fetch(`${BASE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const text = await res.text();
      try {
        return JSON.parse(text) as Record<string, any>;
      } catch {
        throw new Error(`Réponse CinetPay illisible (HTTP ${res.status})`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  /** Crée la page de paiement ; renvoie son URL. */
  async init(p: CinetPayInit): Promise<{ paymentUrl: string }> {
    const json = await this.post('/payment', {
      apikey: this.apiKey,
      site_id: this.siteId,
      transaction_id: p.transactionId,
      amount: p.amount,
      currency: p.currency,
      description: p.description.slice(0, 120),
      notify_url: p.notifyUrl,
      return_url: p.returnUrl,
      channels: p.channels ?? 'ALL',
      lang: p.lang,
      customer_name: p.customer.name,
      customer_surname: p.customer.surname,
      customer_email: p.customer.email,
      customer_phone_number: p.customer.phone ?? '',
      customer_address: 'N/A',
      customer_city: p.customer.city,
      customer_country: p.customer.country,
      customer_zip_code: '00000',
    });
    const url = json?.data?.payment_url;
    if (String(json?.code) !== '201' || typeof url !== 'string') {
      this.logger.warn(`Init CinetPay refusée : ${json?.code} ${json?.message ?? ''} ${json?.description ?? ''}`);
      throw new Error(String(json?.description ?? json?.message ?? 'init_failed'));
    }
    return { paymentUrl: url };
  }

  /** Relit l'état réel de la transaction auprès de CinetPay. */
  async check(transactionId: string): Promise<CinetPayCheck> {
    const json = await this.post('/payment/check', { apikey: this.apiKey, site_id: this.siteId, transaction_id: transactionId });
    const status = String(json?.data?.status ?? '').toUpperCase();
    const amount = json?.data?.amount !== undefined ? Number(json.data.amount) : null;
    return {
      paid: String(json?.code) === '00' && status === 'ACCEPTED' ? true : status === 'REFUSED' ? false : null,
      amount: amount !== null && Number.isFinite(amount) ? amount : null,
      currency: json?.data?.currency ? String(json.data.currency) : null,
      method: json?.data?.payment_method ? String(json.data.payment_method) : null,
      message: json?.message ? String(json.message) : null,
    };
  }
}
