/**
 * Valeurs par défaut des paramètres de la plateforme.
 * Elles sont insérées en base par le seed, puis modifiables par l'admin
 * (PATCH /admin/settings/:key) sans redéploiement.
 */
export interface SettingDefinition {
  value: unknown;
  description: string;
  isPublic: boolean;
}

export const DEFAULT_SETTINGS: Record<string, SettingDefinition> = {
  'platform.name': { value: 'AFRINOV', description: 'Nom de la plateforme', isPublic: true },
  'platform.supportEmail': { value: 'support@afrinov.com', description: 'E-mail du support', isPublic: true },
  'platform.supportWhatsapp': { value: '', description: 'Numéro WhatsApp du support', isPublic: true },
  'platform.defaultLocale': { value: 'fr', description: 'Langue par défaut', isPublic: true },
  'platform.defaultCountry': { value: 'SN', description: 'Pays proposé par défaut', isPublic: true },
  'currency.pivot': { value: 'EUR', description: 'Devise pivot des taux de change (tri / filtre multi-devise)', isPublic: false },
  'moderation.mode': { value: 'POST', description: "PRE = validation avant mise en ligne, POST = en ligne immédiatement puis contrôle", isPublic: false },
  'listing.durationDays': { value: 60, description: "Durée de vie d'une annonce (jours)", isPublic: true },
  'listing.maxImages': { value: 12, description: 'Nombre maximum de photos par annonce', isPublic: true },
  'listing.maxActivePersonal': { value: 30, description: 'Annonces actives max pour un particulier', isPublic: true },
  'listing.maxActiveProfessional': { value: 1000, description: 'Annonces actives max pour un professionnel', isPublic: true },
  'auth.requireVerifiedEmail': { value: true, description: "Exiger un e-mail confirmé pour publier, écrire, acheter (la navigation reste libre)", isPublic: true },
  'listing.requireVerifiedPhone': { value: false, description: 'Exiger un téléphone confirmé pour publier', isPublic: true },
  'listing.phoneRevealDailyLimit': { value: 40, description: 'Numéros affichables par utilisateur et par jour (anti-aspiration)', isPublic: false },
  'reports.autoSuspendThreshold': { value: 3, description: "Nombre de signalements distincts qui suspend automatiquement une annonce", isPublic: false },
  'reviews.minConversationAgeHours': { value: 24, description: "Ancienneté min. d'une conversation pour pouvoir noter sans commande", isPublic: false },
  'auth.maxFailedLogins': { value: 5, description: 'Tentatives de connexion avant verrouillage', isPublic: false },
  'auth.lockMinutes': { value: 15, description: 'Durée du verrouillage (minutes)', isPublic: false },
  'auth.otpTtlMinutes': { value: 10, description: 'Validité des codes OTP (minutes)', isPublic: false },
  'auth.otpResendSeconds': { value: 60, description: "Délai avant renvoi d'un code (secondes)", isPublic: true },
  'orders.autoCompleteDays': { value: 5, description: 'Clôture automatique des commandes livrées non confirmées (jours)', isPublic: false },
  'orders.enabled': { value: true, description: "Activer l'achat dans l'application", isPublic: true },
  'delivery.enabled': { value: true, description: 'Activer la mise en relation avec les livreurs', isPublic: true },
  'notifications.pushTypes': {
    value: ['MESSAGE', 'OFFER', 'ORDER', 'DELIVERY', 'REVIEW', 'LISTING', 'ACCOUNT', 'PROMOTION', 'JOB_APPLICATION', 'SAVED_SEARCH', 'SYSTEM'],
    description: 'Types de notifications envoyées en push sur le téléphone',
    isPublic: false,
  },
  'notifications.emailTypes': { value: ['ORDER', 'ACCOUNT', 'JOB_APPLICATION'], description: 'Types de notifications aussi envoyées par e-mail', isPublic: false },
  'payments.methods': { value: ['CASH_ON_DELIVERY', 'MOBILE_MONEY', 'BANK_TRANSFER'], description: 'Moyens de paiement proposés', isPublic: true },
  'payments.mobileMoneyProviders': { value: ['Orange Money', 'Wave', 'MTN MoMo', 'Moov Money', 'Free Money'], description: 'Opérateurs mobile money affichés', isPublic: true },
  'listing.roomLabels': { value: ['living_room', 'bedroom', 'kitchen', 'bathroom', 'toilet', 'balcony', 'courtyard', 'facade', 'garage', 'terrace', 'other'], description: 'Étiquettes des photos de pièces (logement)', isPublic: true },
};
