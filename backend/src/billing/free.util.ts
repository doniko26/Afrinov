import type { SettingsService } from '../settings/settings.service';

/** Fonctionnalités qui peuvent devenir payantes. */
export type PaidFeature = 'promotions' | 'proAccounts' | 'recruiters' | 'delivery' | 'escrow' | 'ads';

/**
 * Une fonctionnalité est gratuite si le MODE GRATUIT GLOBAL est actif,
 * ou si l'admin l'a explicitement laissée gratuite (monetization.free.<fonctionnalité>).
 */
export async function isFree(settings: SettingsService, feature: PaidFeature): Promise<boolean> {
  if (await settings.bool('monetization.freeMode')) return true;
  return settings.bool(`monetization.free.${feature}`);
}
