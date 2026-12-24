import { api, filePart } from './client';
import type { Inspection, InspectionPhase,
  AppNotification, ChatMessage, City, Conversation, Country, CourierProfile, CategoryNode, Currency, Delivery,
  DeliveryMode, ListingCard, ListingDetail, ListingStatus, ListingType, Me, Order, OrderStatus, Paginated,
  PaymentMethod, PaymentStatus, PendingReview, PromotionPlan, PublicProfile, ReportReason, ReportTarget, Review,
  ReviewContext, SavedSearch, Talent, Tokens, VehicleType, ItemCondition, PriceUnit,
  HandoverInfo, OrderKind, OrderPayOptions, PackInfo, PayChannel, PayEstimate, PayerCountry, PayoutAccount, PayoutMethod,
  AdBanner, AdPlacement, BillingConfig, MyAd, PaymentInit, PaymentState, PromoQuote, ReferralInfo, SellerStats, BusinessDocType, Entitlements, IdentityDocType, MySubscription, SubscriptionPlan, VerificationInfo, MyProResponse, ProAvailability, ProCard, ProDetail, ProInboxItem, ProListParams, ProPhotoItem, ProProfileInput, ProRequestDetail, ProRequestInput, ProRequestSummary, TradeGroup,
  PhoneSession,
  PhoneStatus,
  PhoneChallenge,
  PhoneChallengeStatus,
  PhoneCheck,
} from './types';

export interface PayOptions { online?: boolean; promoCode?: string; useCredit?: boolean }

export interface PickedFile {
  uri: string;
  name?: string | null;
  mimeType?: string | null;
  file?: File;
}

export interface SearchParams {
  q?: string;
  category?: string;
  type?: ListingType;
  countryCode?: string;
  cityId?: string;
  minPrice?: number;
  maxPrice?: number;
  priceCurrency?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  filters?: string;
  condition?: ItemCondition[];
  sellerType?: 'PERSONAL' | 'PROFESSIONAL';
  deliveryAvailable?: boolean;
  urgent?: boolean;
  negotiable?: boolean;
  sort?: 'recent' | 'price_asc' | 'price_desc' | 'popular' | 'nearest';
  page?: number;
  limit?: number;
}

export interface ListingInput {
  categoryId: string;
  type: ListingType;
  title: string;
  description: string;
  priceAmount?: number;
  currencyCode?: string;
  priceUnit?: PriceUnit;
  isNegotiable?: boolean;
  condition?: ItemCondition;
  attributes?: Record<string, unknown>;
  quantity?: number;
  cityId: string;
  neighborhood?: string;
  landmark?: string;
  latitude?: number;
  longitude?: number;
  contactPhone?: string;
  showPhone?: boolean;
  allowMessages?: boolean;
  deliveryAvailable?: boolean;
}

/** emailSent : renvoyé à l'inscription (faux = le code n'a pas pu partir) */
type AuthResult = { user: Me; tokens: Tokens; emailSent?: boolean; isNew?: boolean };

export const Auth = {
  checkEmail: (email: string) => api<{ exists: boolean; methods: string[] }>('/auth/check-email', { body: { email }, auth: false }),
  login: (email: string, password: string) => api<AuthResult>('/auth/login', { body: { email, password }, auth: false }),
  register: (body: { email: string; password: string; displayName: string; accountType: 'PERSONAL' | 'PROFESSIONAL'; countryCode?: string; phone: string; locale: string; acceptTerms: true }) =>
    api<AuthResult>('/auth/register', { body, auth: false }),
  /** Connexion sans mot de passe : envoie un code à 6 chiffres par e-mail (même réponse si le compte n'existe pas encore). */
  loginCodeRequest: (email: string, locale: string) => api<{ sent: boolean; resendSeconds: number; ttlMinutes: number }>('/auth/login-code/request', { body: { email, locale }, auth: false }),
  /** Ouvre la session avec le code reçu, ou crée le compte (isNew) si l'adresse est nouvelle. */
  loginCodeVerify: (email: string, code: string, locale: string) => api<AuthResult>('/auth/login-code/verify', { body: { email, code, locale }, auth: false }),
  google: (idToken: string, locale: string) => api<AuthResult>('/auth/google', { body: { idToken, locale }, auth: false }),
  logout: (refreshToken?: string) => api<{ success: boolean }>('/auth/logout', { body: { refreshToken } }),
  verifyEmail: (code: string) => api<{ verified: boolean }>('/auth/email/verify', { body: { code } }),
  resendEmail: () => api<{ sent?: boolean; alreadyVerified?: boolean }>('/auth/email/resend', { body: {} }),
  forgot: (email: string) => api<{ sent: boolean }>('/auth/password/forgot', { body: { email }, auth: false }),
  reset: (email: string, code: string, password: string) => api<{ success: boolean }>('/auth/password/reset', { body: { email, code, password }, auth: false }),
};

/** Connexion par numéro + code secret à 6 chiffres (numéro prouvé par WhatsApp), et e-mail facultatif. */
export const PhoneAuth = {
  check: (countryCode: string, phone: string) => api<PhoneCheck>('/auth/phone-login/check', { body: { countryCode, phone }, auth: false }),
  /** Preuve du numéro par WhatsApp : SIGNUP = création du compte, RESET = nouveau code secret. */
  challenge: (countryCode: string, phone: string, purpose: 'SIGNUP' | 'RESET', locale: string) =>
    api<PhoneChallenge>('/auth/phone-login/challenge', { body: { countryCode, phone, purpose, locale }, auth: false }),
  status: (id: string) => api<PhoneChallengeStatus>(`/auth/phone-login/challenge/${id}`, { auth: false }),
  confirm: (id: string, code: string) => api<{ status: 'verified' }>(`/auth/phone-login/challenge/${id}/confirm`, { body: { code }, auth: false }),
  useSenderNumber: (id: string) => api<{ status: 'verified' }>(`/auth/phone-login/challenge/${id}/use-sender-number`, { method: 'POST', auth: false }),
  register: (body: { challengeId: string; pin: string; displayName: string; accountType: 'PERSONAL' | 'PROFESSIONAL'; locale: string }) =>
    api<AuthResult>('/auth/phone-login/register', { body, auth: false }),
  login: (countryCode: string, phone: string, pin: string) => api<AuthResult>('/auth/phone-login/login', { body: { countryCode, phone, pin }, auth: false }),
  reset: (challengeId: string, pin: string) => api<AuthResult>('/auth/phone-login/reset', { body: { challengeId, pin }, auth: false }),
  /** Compte connecté : définir ou changer son code secret (l'ancien est exigé s'il existe). */
  setPin: (pin: string, currentPin?: string) => api<{ success: boolean; user: Me }>('/auth/pin', { body: { pin, ...(currentPin ? { currentPin } : {}) } }),
  addEmail: (email: string) => api<{ sent: boolean; resendSeconds: number; ttlMinutes: number }>('/auth/email/add', { body: { email } }),
  confirmEmail: (email: string, code: string) => api<{ verified: boolean; user: Me }>('/auth/email/confirm', { body: { email, code } }),
};

/** Numéro de téléphone prouvé par WhatsApp. */
export const PhoneApi = {
  start: (phone: string, countryCode?: string) => api<PhoneSession>('/auth/phone/start', { body: { phone, ...(countryCode ? { countryCode } : {}) } }),
  status: (id: string) => api<PhoneStatus>(`/auth/phone/${id}`),
  confirm: (id: string, code: string) => api<PhoneStatus>(`/auth/phone/${id}/confirm`, { body: { code } }),
  useSenderNumber: (id: string) => api<PhoneStatus>(`/auth/phone/${id}/use-sender-number`, { method: 'POST' }),
};

export const MeApi = {
  get: () => api<Me>('/me'),
  /** premier choix du pays, ou déménagement (numéro du nouveau pays obligatoire) */
  changeCountry: (countryCode: string, phone: string) => api<Me>('/me/country', { body: { countryCode, phone } }),
  deleteAccount: () => api<unknown>('/me', { method: 'DELETE' }),
  update: (body: Partial<Pick<Me, 'displayName' | 'firstName' | 'lastName' | 'bio' | 'locale' | 'preferredCurrencyCode' | 'countryCode' | 'cityId' | 'showPhone' | 'whatsappNumber' | 'addressLine' | 'neighborhood' | 'postalCode'> & { phone: string }>) =>
    api<Me>('/me', { method: 'PATCH', body }),
  avatar: (file: PickedFile) => {
    const form = new FormData();
    form.append('file', filePart(file));
    return api<{ avatarUrl: string }>('/me/avatar', { form });
  },
  stats: () => api<{ listings: Record<string, number>; views: number; favorites: number; contacts: number; orders: Record<string, number> }>('/me/stats'),
  listings: (status?: ListingStatus, page = 1) => api<Paginated<ListingCard>>('/me/listings', { query: { status, page, limit: 30 } }),
  favorites: (page = 1) => api<Paginated<ListingCard>>('/me/favorites', { query: { page, limit: 30 } }),
  savedSearches: () => api<SavedSearch[]>('/me/saved-searches'),
  saveSearch: (name: string, query: Record<string, unknown>) => api<SavedSearch>('/me/saved-searches', { body: { name, query, notify: true } }),
  updateSavedSearch: (id: string, notify: boolean) => api<SavedSearch>(`/me/saved-searches/${id}`, { method: 'PATCH', body: { notify } }),
  deleteSavedSearch: (id: string) => api<{ success: boolean }>(`/me/saved-searches/${id}`, { method: 'DELETE' }),
  pendingReviews: () => api<PendingReview[]>('/me/reviews/pending'),
};

export const Catalog = {
  categories: () => api<CategoryNode[]>('/categories', { auth: false }),
  countries: () => api<Country[]>('/geo/countries', { auth: false }),
  /** Pays où l'on peut habiter (inclut la France / les USA une fois leur pack ouvert). */
  residenceCountries: () => api<Country[]>('/geo/countries', { query: { scope: 'residence' }, auth: false }),
  cities: (countryCode: string, q?: string) => api<City[]>(`/geo/countries/${countryCode}/cities`, { query: { q }, auth: false }),
  currencies: () => api<Currency[]>('/currencies', { auth: false }),
  settings: () => api<Record<string, unknown>>('/settings/public', { auth: false }),
};

export const Listings = {
  search: (params: SearchParams) => api<Paginated<ListingCard>>('/listings', { query: params as Record<string, string | number | boolean | string[] | undefined> }),
  featured: (countryCode?: string) => api<ListingCard[]>('/listings/featured', { query: { countryCode } }),
  detail: (id: string) => api<ListingDetail>(`/listings/${id}`),
  similar: (id: string) => api<ListingCard[]>(`/listings/${id}/similar`),
  matches: (id: string) => api<{ total: number; items: ListingCard[] }>(`/listings/${id}/matches`),
  create: (body: ListingInput) => api<{ id: string; reference: string; status: ListingStatus }>('/listings', { body }),
  update: (id: string, body: Partial<ListingInput>) => api<ListingDetail>(`/listings/${id}`, { method: 'PATCH', body }),
  uploadImages: (id: string, files: PickedFile[], roomLabels: (string | null)[]) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', filePart(f)));
    form.append('roomLabels', JSON.stringify(roomLabels));
    return api<unknown[]>(`/listings/${id}/images`, { form });
  },
  removeImage: (id: string, imageId: string) => api(`/listings/${id}/images/${imageId}`, { method: 'DELETE' }),
  publish: (id: string) => api<{ id: string; reference: string; status: ListingStatus; awaitingIdentity?: boolean }>(`/listings/${id}/publish`, { body: {} }),
  sold: (id: string) => api(`/listings/${id}/sold`, { body: {} }),
  renew: (id: string) => api(`/listings/${id}/renew`, { body: {} }),
  archive: (id: string) => api(`/listings/${id}/archive`, { body: {} }),
  remove: (id: string) => api(`/listings/${id}`, { method: 'DELETE' }),
  revealPhone: (id: string) => api<{ phone: string; verified?: boolean; whatsapp: string | null; whatsappUrl: string | null }>(`/listings/${id}/reveal-phone`, { body: {} }),
  favorite: (id: string, on: boolean) => api<{ isFavorite: boolean }>(`/listings/${id}/favorite`, { method: on ? 'POST' : 'DELETE' }),
  apply: (id: string, coverLetter?: string) => {
    const form = new FormData();
    if (coverLetter) form.append('coverLetter', coverLetter);
    return api(`/listings/${id}/apply`, { form });
  },
  withdrawApplication: (applicationId: string) => api(`/me/applications/${applicationId}/withdraw`, { body: {} }),
};

export const Messaging = {
  start: (body: { listingId?: string; recipientId?: string; body: string }) => api<{ conversationId: string; message: ChatMessage }>('/conversations', { body }),
  list: (page = 1, archived = false) => api<Paginated<Conversation>>('/conversations', { query: { page, limit: 30, archived } }),
  get: (id: string) => api<Conversation>(`/conversations/${id}`),
  messages: (id: string, before?: string) => api<{ items: ChatMessage[]; hasMore: boolean; nextCursor: string | null }>(`/conversations/${id}/messages`, { query: { before, limit: 40 } }),
  send: (id: string, body: string) => api<ChatMessage>(`/conversations/${id}/messages`, { body: { body } }),
  image: (id: string, file: PickedFile) => {
    const form = new FormData();
    form.append('file', filePart(file));
    return api<ChatMessage>(`/conversations/${id}/images`, { form });
  },
  offer: (id: string, amount: number, note?: string) => api<ChatMessage>(`/conversations/${id}/offers`, { body: { amount, note } }),
  respondOffer: (messageId: string, accept: boolean) => api<ChatMessage>(`/messages/${messageId}/offer-response`, { body: { accept } }),
  read: (id: string) => api(`/conversations/${id}/read`, { body: {} }),
  archive: (id: string, archived: boolean) => api(`/conversations/${id}/archive`, { method: 'PATCH', body: { archived } }),
};

export const Orders = {
  create: (body: {
    listingId: string; quantity: number; paymentMethod: PaymentMethod; deliveryMode: DeliveryMode; deliveryCityId?: string;
    deliveryNeighborhood?: string; deliveryLandmark?: string; deliveryPhone?: string; buyerNote?: string; offerMessageId?: string;
    protected?: boolean;
    kind?: OrderKind; periods?: number; payerCountryCode?: string; onSiteName?: string; onSitePhone?: string; onSiteRelation?: string;
  }) => api<Order>('/orders', { body }),
  /** Achat protégé : lance le paiement en ligne (l'argent reste chez Occa’Z Market jusqu'à la réception). `channel` = paiement depuis l'étranger. */
  pay: (id: string, channel?: PayChannel) => api<{ payment: PaymentInit }>(`/orders/${id}/pay`, { body: channel ? { channel } : {} }),
  /** Code de remise (acheteur) : à donner à la personne sur place. */
  handover: (id: string) => api<HandoverInfo>(`/orders/${id}/handover`),
  /** Le vendeur saisit le code reçu : la remise est prouvée. */
  confirmHandover: (id: string, code: string) => api<Order>(`/orders/${id}/handover`, { body: { code } }),
  list: (role?: 'buyer' | 'seller', status?: OrderStatus, page = 1) => api<Paginated<Order>>('/orders', { query: { role, status, page, limit: 30 } }),
  one: (id: string) => api<Order>(`/orders/${id}`),
  /** Ce qui attend une action de ma part (pastille « Mes commandes »). */
  pendingCount: () => api<{ buying: number; selling: number; total: number }>('/orders/pending-count'),
  /** Conversation de la commande, ouverte sans envoyer de message. */
  conversation: (id: string) => api<{ conversationId: string }>(`/orders/${id}/conversation`, { body: {} }),
  accept: (id: string, opts?: number | { deliveryFee?: number; securityDeposit?: number; payoutAccountId?: string }) =>
    api<Order>(`/orders/${id}/accept`, { body: typeof opts === 'number' || opts === undefined ? { deliveryFee: opts } : opts }),
  reject: (id: string, reason?: string) => api<Order>(`/orders/${id}/reject`, { body: { reason } }),
  cancel: (id: string, reason?: string) => api<Order>(`/orders/${id}/cancel`, { body: { reason } }),
  ship: (id: string) => api<Order>(`/orders/${id}/ship`, { body: {} }),
  delivered: (id: string) => api<Order>(`/orders/${id}/delivered`, { body: {} }),
  confirm: (id: string) => api<Order>(`/orders/${id}/confirm`, { body: {} }),
  dispute: (id: string, reason?: string) => api<Order>(`/orders/${id}/dispute`, { body: { reason } }),
  payment: (id: string, paymentStatus: PaymentStatus, paymentReference?: string) =>
    api<Order>(`/orders/${id}/payment`, { method: 'PATCH', body: { paymentStatus, paymentReference } }),
  // état des lieux (photos privées)
  inspection: (id: string) => api<Inspection>(`/orders/${id}/inspection`),
  inspectionAdd: (id: string, phase: InspectionPhase, file: PickedFile, zone?: string) => {
    const form = new FormData();
    form.append('phase', phase);
    if (zone) form.append('zone', zone);
    form.append('file', filePart(file));
    return api<Inspection>(`/orders/${id}/inspection`, { form });
  },
  inspectionRemove: (id: string, photoId: string) => api<Inspection>(`/orders/${id}/inspection/${photoId}`, { method: 'DELETE' }),
  // caution de location
  depositRelease: (id: string) => api(`/orders/${id}/deposit/release`, { body: {} }),
  depositClaim: (id: string, amount: number, reason: string) => api(`/orders/${id}/deposit/claim`, { body: { amount, reason } }),
  depositAccept: (id: string) => api(`/orders/${id}/deposit/accept`, { body: {} }),
  depositContest: (id: string, note: string) => api(`/orders/${id}/deposit/contest`, { body: { note } }),
  depositReturned: (id: string) => api(`/orders/${id}/deposit/returned`, { body: {} }),
};

export const Couriers = {
  list: (cityId?: string) => api<Paginated<CourierProfile>>('/couriers', { query: { cityId, available: true, limit: 30 } }),
  me: () => api<CourierProfile>('/couriers/me'),
  apply: (body: { vehicleType: VehicleType; baseCityId: string; zoneCityIds?: string[]; basePrice?: number; currencyCode?: string; bio?: string; vehiclePlate?: string }) =>
    api<CourierProfile>('/couriers/apply', { body }),
  availability: (isAvailable: boolean) => api<{ isAvailable: boolean }>('/couriers/me/availability', { method: 'PATCH', body: { isAvailable } }),
};

export const Deliveries = {
  create: (body: { orderId: string; courierId?: string; proposedFee?: number }) => api<Delivery>('/deliveries', { body }),
  list: (role?: 'requester' | 'courier') => api<Paginated<Delivery>>('/deliveries', { query: { role, limit: 30 } }),
  available: () => api<Paginated<Delivery>>('/deliveries/available', { query: { limit: 30 } }),
  one: (id: string) => api<Delivery>(`/deliveries/${id}`),
  accept: (id: string, fee?: number) => api<Delivery>(`/deliveries/${id}/accept`, { body: { fee } }),
  decline: (id: string) => api(`/deliveries/${id}/decline`, { body: {} }),
  pickup: (id: string) => api<Delivery>(`/deliveries/${id}/pickup`, { body: {} }),
  deliver: (id: string, code: string) => api<Delivery>(`/deliveries/${id}/deliver`, { body: { code } }),
  fail: (id: string, note?: string) => api<Delivery>(`/deliveries/${id}/fail`, { body: { note } }),
  cancel: (id: string, note?: string) => api<Delivery>(`/deliveries/${id}/cancel`, { body: { note } }),
  location: (id: string, latitude: number, longitude: number) => api(`/deliveries/${id}/location`, { body: { latitude, longitude } }),
  resendCode: (id: string) => api<{ sent: boolean; confirmationCode?: string }>(`/deliveries/${id}/resend-code`, { body: {} }),
};

export const Users = {
  profile: (id: string) => api<PublicProfile>(`/users/${id}`),
  listings: (id: string, page = 1) => api<Paginated<ListingCard>>(`/users/${id}/listings`, { query: { page, limit: 20 } }),
  reviews: (id: string, page = 1) => api<Paginated<Review> & { average: number }>(`/users/${id}/reviews`, { query: { page, limit: 20 } }),
  block: (id: string) => api(`/users/${id}/block`, { body: {} }),
};

export const Reviews = {
  create: (body: { targetUserId: string; context: ReviewContext; rating: number; comment?: string; orderId?: string; deliveryId?: string; listingId?: string; proTargetId?: string }) =>
    api<Review>('/reviews', { body }),
};

export const Reports = {
  create: (targetType: ReportTarget, targetId: string, reason: ReportReason, details?: string) =>
    api<{ id: string }>('/reports', { body: { targetType, targetId, reason, details } }),
};

export const Notifications = {
  list: (page = 1) => api<Paginated<AppNotification>>('/notifications', { query: { page, limit: 30 } }),
  unread: () => api<{ notifications: number; messages: number }>('/notifications/unread-count'),
  read: (id: string) => api(`/notifications/${id}/read`, { body: {} }),
  readAll: () => api('/notifications/read-all', { body: {} }),
  registerPushToken: (token: string, platform: 'android' | 'ios' | 'web') =>
    api<{ id: string }>('/notifications/push-tokens', { body: { token, platform } }),
  removePushToken: (token: string) => api<{ success: boolean }>(`/notifications/push-tokens/${encodeURIComponent(token)}`, { method: 'DELETE' }),
};

export const Jobs = {
  talents: (q?: string, cityId?: string, page = 1) => api<Paginated<Talent>>('/talents', { query: { q, cityId, page, limit: 20 } }),
  myProfile: () => api<Talent>('/me/professional-profile'),
  saveProfile: (body: { headline: string; summary?: string; trades?: string[]; skills?: string[]; experienceYears?: number; cityId?: string; isOpenToWork?: boolean; isPublic?: boolean }) =>
    api<Talent>('/me/professional-profile', { method: 'PUT', body }),
  uploadCv: (file: PickedFile) => {
    const form = new FormData();
    form.append('file', filePart({ ...file, mimeType: file.mimeType ?? 'application/pdf' }));
    return api<{ cvUrl: string }>('/me/professional-profile/cv', { form });
  },
};

export const Promotions = {
  plans: () => api<PromotionPlan[]>('/promotions/plans'),
  request: (listingId: string, planId: string, paymentMethod: PaymentMethod, paymentReference?: string, opts?: PayOptions) =>
    api<{ payment?: PaymentInit }>(`/listings/${listingId}/promotions`, { body: { planId, paymentMethod, paymentReference, ...opts } }),
};

export const Billing = {
  config: () => api<BillingConfig>('/billing/config', { auth: false }),
  plans: () => api<SubscriptionPlan[]>('/billing/plans', { auth: false }),
  entitlements: () => api<Entitlements>('/me/entitlements'),
  mine: () => api<MySubscription[]>('/me/subscriptions'),
  subscribe: (planId: string, paymentMethod: PaymentMethod, paymentReference?: string, opts?: Pick<PayOptions, 'online' | 'promoCode'>) =>
    api<{ free: boolean; status: string; payment?: PaymentInit }>('/billing/subscribe', { body: { planId, paymentMethod, paymentReference, ...opts } }),
  trial: () => api<{ days: number }>('/billing/trial', { body: {} }),
};

export const Verification = {
  status: () => api<VerificationInfo>('/me/verification'),
  submitIdentity: (p: { documentType: IdentityDocType; challengeCode?: string; front: PickedFile; back?: PickedFile; selfie?: PickedFile }) => {
    const form = new FormData();
    form.append('documentType', p.documentType);
    if (p.challengeCode) form.append('challengeCode', p.challengeCode);
    form.append('front', filePart(p.front));
    if (p.back) form.append('back', filePart(p.back));
    if (p.selfie) form.append('selfie', filePart(p.selfie));
    return api<{ id: string; status: string }>('/me/identity', { form, timeoutMs: 120_000 });
  },
  submitBusinessDocument: (docType: BusinessDocType, file: PickedFile, number?: string) => {
    const form = new FormData();
    form.append('docType', docType);
    if (number) form.append('number', number);
    form.append('file', filePart(file));
    return api<unknown>('/me/verification/business-documents', { form, timeoutMs: 120_000 });
  },
};

export const Payments = {
  status: (id: string) => api<PaymentState>(`/payments/${id}`),
  /** Virement effectué : le payeur le déclare (la plateforme le confirme à réception). */
  declare: (id: string, proofRef?: string) => api<PaymentState>(`/payments/${id}/declare`, { body: { proofRef } }),
};

/** Pack pays & paiement depuis l'étranger. */
export const Diaspora = {
  payerCountries: () => api<PayerCountry[]>('/packs/payer-countries', { auth: false }),
  pack: (code: string) => api<PackInfo>(`/packs/${code}`, { auth: false }),
  estimate: (q: { listingId: string; payer: string; kind?: OrderKind; periods?: number; quantity?: number }) =>
    api<PayEstimate>('/diaspora/estimate', { query: q }),
  options: (orderId: string) => api<OrderPayOptions>(`/diaspora/orders/${orderId}/options`),
};

export interface PayoutAccountInput {
  method: PayoutMethod; countryCode?: string; holderName: string; phone?: string; bankName?: string; iban?: string; isDefault?: boolean;
}
export const PayoutAccounts = {
  list: () => api<PayoutAccount[]>('/payout-accounts'),
  create: (body: PayoutAccountInput) => api<PayoutAccount>('/payout-accounts', { body }),
  update: (id: string, body: PayoutAccountInput) => api<PayoutAccount>(`/payout-accounts/${id}`, { method: 'PATCH', body }),
  remove: (id: string) => api<{ success: boolean }>(`/payout-accounts/${id}`, { method: 'DELETE' }),
};

export const Growth = {
  referral: () => api<ReferralInfo>('/me/referral'),
  applyReferral: (code: string) => api<{ ok: boolean }>('/me/referral/apply', { body: { code } }),
  quote: (code: string, amount: number, currencyCode: string) => api<PromoQuote>('/me/promo/quote', { body: { code, amount, currencyCode } }),
  redeem: (code: string) => api<{ credits: number; boostCredits: number }>('/me/promo/redeem', { body: { code } }),
};

export const Stats = {
  mine: (days = 7) => api<SellerStats>('/me/insights', { query: { days } }),
};

export const Analytics = {
  send: (events: { name: string; props?: Record<string, unknown> }[], anonId: string, platform: string) =>
    api<{ ok: boolean }>('/events', { body: { events, anonId, platform }, timeoutMs: 8000 }),
};

export const Ads = {
  mine: () => api<MyAd[]>('/ads/mine'),
  create: (p: { title: string; placement: AdPlacement; days: number; targetUrl?: string; promoCode?: string; online?: boolean; image: PickedFile }) => {
    const form = new FormData();
    form.append('title', p.title);
    form.append('placement', p.placement);
    form.append('days', String(p.days));
    if (p.targetUrl) form.append('targetUrl', p.targetUrl);
    if (p.promoCode) form.append('promoCode', p.promoCode);
    if (p.online) form.append('online', 'true');
    form.append('image', filePart(p.image));
    return api<{ id: string; status: string; amount: number; currency: string; payment: PaymentInit | null }>('/ads/mine', { form, timeoutMs: 120_000 });
  },
  serve: (placement: AdPlacement, country?: string) => api<AdBanner[]>('/ads', { query: { placement, country }, auth: false }),
  click: (id: string) => api<{ targetUrl: string | null }>(`/ads/${id}/click`, { body: {}, auth: false }),
};

/** Fiches métiers : annuaire des artisans, ma fiche, demandes multiples, boîte de réception. */
export const Pros = {
  trades: (countryCode?: string, cityId?: string) => api<TradeGroup[]>('/pros/trades', { query: { countryCode, cityId }, auth: false }),
  list: (params: ProListParams) => api<Paginated<ProCard>>('/pros', { query: params as Record<string, string | number | boolean | undefined> }),
  detail: (id: string) => api<ProDetail>(`/pros/${id}`),
  // ma fiche
  me: () => api<MyProResponse>('/pros/me'),
  save: (body: ProProfileInput) => api<MyProResponse>('/pros/me', { method: 'PUT', body }),
  publish: () => api<MyProResponse>('/pros/me/publish', { body: {} }),
  pause: () => api<MyProResponse>('/pros/me/pause', { body: {} }),
  resume: () => api<MyProResponse>('/pros/me/resume', { body: {} }),
  remove: () => api<{ deleted: boolean }>('/pros/me', { method: 'DELETE' }),
  setAvailability: (availability: ProAvailability, availabilityNote?: string) => api<MyProResponse>('/pros/me/availability', { method: 'PATCH', body: { availability, availabilityNote } }),
  addPhotos: (files: PickedFile[]) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', filePart(f)));
    return api<ProPhotoItem[]>('/pros/me/photos', { form });
  },
  removePhoto: (photoId: string) => api<{ deleted: boolean }>(`/pros/me/photos/${photoId}`, { method: 'DELETE' }),
  assistBio: (body: { tradeId: string; yearsExperience?: number; cityId?: string; skills?: string[]; services?: string[]; travels?: boolean; emergency?: boolean; ownTools?: boolean }) =>
    api<{ headline: string; about: string; suggestedSkills: string[]; suggestedServices: string[] }>('/pros/me/assist/bio', { body }),
  // demandes du client
  requestPhotos: (files: PickedFile[]) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', filePart(f)));
    return api<{ urls: string[] }>('/pros/requests/photos', { form });
  },
  createRequest: (body: ProRequestInput) => api<ProRequestDetail>('/pros/requests', { body }),
  myRequests: (scope?: 'active' | 'done', page = 1) => api<Paginated<ProRequestSummary>>('/pros/requests/mine', { query: { scope, page, limit: 20 } }),
  request: (id: string) => api<ProRequestDetail>(`/pros/requests/${id}`),
  suggestions: (id: string) => api<ProCard[]>(`/pros/requests/${id}/suggestions`),
  addTargets: (id: string, profileIds: string[]) => api<ProRequestDetail>(`/pros/requests/${id}/targets`, { body: { profileIds } }),
  hire: (id: string, targetId: string) => api<ProRequestDetail>(`/pros/requests/${id}/hire`, { body: { targetId } }),
  cancel: (id: string) => api<ProRequestDetail>(`/pros/requests/${id}/cancel`, { body: {} }),
  // boîte de réception de l'artisan
  inbox: (scope: 'new' | 'active' | 'done', page = 1) => api<Paginated<ProInboxItem> & { newCount: number }>('/pros/inbox', { query: { scope, page, limit: 20 } }),
  inboxItem: (id: string) => api<ProInboxItem>(`/pros/inbox/${id}`),
  respond: (id: string, body: { action: 'ACCEPT' | 'QUOTE' | 'DECLINE'; message?: string; quoteAmount?: number; quoteCurrency?: string }) =>
    api<{ id: string; status: string; conversationId?: string }>(`/pros/inbox/${id}/respond`, { body }),
};
