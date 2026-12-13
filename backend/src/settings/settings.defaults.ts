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
  'platform.name': { value: 'ARDOLAND', description: 'Nom de la plateforme', isPublic: true },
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
  'pros.enabled': { value: true, description: "Activer l'annuaire des artisans et prestataires (fiches métiers)", isPublic: true },
  'pros.maxBatchSize': { value: 5, description: 'Nombre maximum d\'artisans contactés en une seule demande', isPublic: true },
  'pros.maxTargetsPerRequest': { value: 10, description: "Nombre maximum d'artisans au total pour une même demande (ajouts compris)", isPublic: true },
  'pros.maxOpenRequests': { value: 10, description: 'Demandes ouvertes simultanées par client', isPublic: false },
  'pros.requestExpiryHours': { value: 72, description: "Durée de vie d'une demande sans artisan retenu (heures)", isPublic: true },
  'pros.reminderHours': { value: 12, description: "Délai avant de relancer un artisan qui n'a pas répondu (heures)", isPublic: false },
  'pros.nudgeHours': { value: 24, description: "Délai avant de proposer d'autres artisans au client sans réponse (heures)", isPublic: false },
  'pros.maxPhotos': { value: 10, description: 'Photos de réalisations par fiche', isPublic: true },
  'pros.maxExperiences': { value: 12, description: "Expériences listées par fiche", isPublic: true },
  'orders.enabled': { value: true, description: "Activer l'achat dans l'application", isPublic: true },
  'delivery.enabled': { value: true, description: 'Activer la mise en relation avec les livreurs', isPublic: true },
  'notifications.pushTypes': {
    value: ['MESSAGE', 'OFFER', 'ORDER', 'DELIVERY', 'REVIEW', 'LISTING', 'ACCOUNT', 'PROMOTION', 'JOB_APPLICATION', 'SAVED_SEARCH', 'PRO_REQUEST', 'SYSTEM'],
    description: 'Types de notifications envoyées en push sur le téléphone',
    isPublic: false,
  },
  'notifications.emailTypes': { value: ['ORDER', 'ACCOUNT', 'JOB_APPLICATION'], description: 'Types de notifications aussi envoyées par e-mail', isPublic: false },
  'payments.methods': { value: ['CASH_ON_DELIVERY', 'MOBILE_MONEY', 'BANK_TRANSFER'], description: 'Moyens de paiement proposés', isPublic: true },
  'payments.mobileMoneyProviders': { value: ['Orange Money', 'Wave', 'MTN MoMo', 'Moov Money', 'Free Money'], description: 'Opérateurs mobile money affichés', isPublic: true },
  // ---- Monétisation : tout est gratuit au départ ; l'admin active les paiements quand il veut
  'monetization.freeMode': { value: true, description: "MODE GRATUIT GLOBAL : tant qu'il est activé, tout est gratuit (mises en avant, abonnements, livraison)", isPublic: true },
  'monetization.free.promotions': { value: false, description: 'Mises en avant gratuites même hors mode gratuit global', isPublic: true },
  'monetization.free.proAccounts': { value: false, description: 'Compte Pro gratuit même hors mode gratuit global', isPublic: true },
  'monetization.free.recruiters': { value: false, description: 'Offres d\'emploi et accès aux talents gratuits même hors mode gratuit global', isPublic: true },
  'monetization.free.delivery': { value: false, description: 'Aucune commission sur les livraisons même hors mode gratuit global', isPublic: true },
  'monetization.deliveryCommissionPct': { value: 10, description: 'Commission Ardoland sur chaque livraison (% du tarif convenu), appliquée hors gratuité', isPublic: true },
  'monetization.freeProMaxActive': { value: 10, description: "Annonces actives max d'un compte professionnel sans abonnement Pro (hors gratuité)", isPublic: true },
  'monetization.paymentInstructions': {
    value: { 'Orange Money': { number: '', holder: '' }, Wave: { number: '', holder: '' }, 'MTN MoMo': { number: '', holder: '' }, 'Moov Money': { number: '', holder: '' } },
    description: "Numéros Mobile Money de réception des paiements (affichés dans l'application)",
    isPublic: true,
  },
  'ads.enabled': { value: true, description: 'Afficher les bannières publicitaires', isPublic: true },
  'monetization.free.escrow': { value: false, description: "Achat protégé sans commission même hors mode gratuit global", isPublic: true },
  'monetization.free.ads': { value: false, description: 'Publicités en libre-service gratuites même hors mode gratuit global', isPublic: true },
  'monetization.trialDays': { value: 14, description: "Durée de l'essai Pro offert (jours, une seule fois par compte professionnel ; 0 = désactivé)", isPublic: true },
  'referral.rewardCredits': { value: 2, description: 'Crédits de mise en avant offerts au parrain ET au filleul quand le filleul est vérifié (0 = parrainage désactivé)', isPublic: true },
  'payments.auto.enabled': { value: true, description: "Autoriser le paiement en ligne automatique (Mobile Money / carte). Nécessite CINETPAY_API_KEY et CINETPAY_SITE_ID côté serveur", isPublic: true },
  'escrow.enabled': { value: true, description: 'Proposer « Achat protégé » : Ardoland garde le paiement jusqu\'à la réception', isPublic: true },
  'escrow.commissionPct': { value: 5, description: "Commission Ardoland sur un achat protégé (% du montant des articles), hors gratuité", isPublic: true },
  'escrow.payWithinHours': { value: 48, description: "Délai pour payer une commande protégée acceptée, passé ce délai elle est annulée", isPublic: true },
  // ---- Pack pays / paiement diaspora
  'diaspora.enabled': { value: true, description: "Autoriser les achats, locations et réservations payés depuis l'étranger (selon le pack de chaque pays)", isPublic: true },
  'diaspora.releaseDelayHours': { value: 24, description: "Après la remise du bien confirmée par code, délai avant libération automatique des fonds au vendeur (heures)", isPublic: false },
  'diaspora.quoteValidMinutes': { value: 30, description: 'Durée de validité du taux de change figé au moment du paiement (minutes)', isPublic: false },
  'diaspora.transferValidHours': { value: 72, description: 'Délai pour effectuer un virement bancaire après création du paiement (heures)', isPublic: true },
  'diaspora.bankTransfer': {
    value: { EUR: { accountName: '', iban: '', bic: '', bankName: '' }, USD: { accountName: '', accountNumber: '', routing: '', bankName: '' } },
    description: 'Coordonnées bancaires de réception des virements (SEPA / ACH), affichées au payeur avec sa référence',
    isPublic: false,
  },
  'ads.selfService.enabled': { value: true, description: 'Les annonceurs peuvent acheter une bannière eux-mêmes depuis l\'application', isPublic: true },
  'ads.currency': { value: 'XOF', description: 'Devise de facturation des publicités', isPublic: true },
  'ads.pricePerDay': { value: { HOME_TOP: 3000, SEARCH_TOP: 2000, LISTING_BOTTOM: 1000, FEED_INLINE: 1500 }, description: 'Tarif par jour et par emplacement (devise ci-dessus)', isPublic: true },
  'ads.maxDays': { value: 30, description: "Durée maximale d'une campagne en libre-service (jours)", isPublic: true },
  'nudges.enabled': { value: true, description: 'Relances automatiques aux vendeurs (annonce qui expire, aucun contact, bilan hebdomadaire)', isPublic: false },
  'moderation.flagPhoneInText': { value: true, description: "Signaler les annonces qui contiennent un numéro de téléphone ou un e-mail dans le titre/la description", isPublic: false },
  'moderation.flagDuplicates': { value: true, description: 'Signaler les annonces en doublon (même titre, même catégorie, 30 jours)', isPublic: false },
  'analytics.enabled': { value: true, description: "Collecter les événements d'usage anonymes (entonnoir de publication, erreurs)", isPublic: false },
  // ---- Vérification d'identité
  'verification.requiredToPublish': { value: true, description: "Exiger pièce d'identité + selfie validés (ou en cours de validation) avant de publier une annonce", isPublic: true },
  'verification.requireSelfie': { value: true, description: "Exiger un selfie tenant la pièce d'identité et un papier avec le code du jour", isPublic: true },
  'verification.requireBusinessDocsForPro': { value: true, description: "Exiger au moins un document d'entreprise (RCCM, NIF…) pour publier avec un compte professionnel", isPublic: true },
  'listing.roomLabels': { value: ['living_room', 'bedroom', 'kitchen', 'bathroom', 'toilet', 'balcony', 'courtyard', 'facade', 'garage', 'terrace', 'other'], description: 'Étiquettes des photos de pièces (logement)', isPublic: true },
};
