import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import type { PaymentInit } from '@/api/types';

/** Ouvre la page de paiement (CinetPay ou Stripe : Mobile Money / carte) dans le navigateur intégré. */
export async function openCheckout(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url, { dismissButtonStyle: 'close', showTitle: true });
  } catch {
    /* navigateur indisponible : l'écran de suivi propose un bouton pour réessayer */
  }
}

/**
 * Démarre un paiement en ligne : affiche l'écran de suivi (qui vérifie le paiement tout seul)
 * puis ouvre la page de paiement par-dessus.
 */
export function startPayment(p: PaymentInit): void {
  router.push({ pathname: '/payment/[id]', params: { id: p.id, url: p.paymentUrl ?? '' } });
}
