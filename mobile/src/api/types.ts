/** Types des réponses de l'API Occa’Z Market (miroir des "presenters" du backend). */

export type ListingType = 'SALE' | 'RENT' | 'SERVICE' | 'JOB_OFFER' | 'JOB_SEEKING' | 'WANTED';
export type ListingStatus = 'DRAFT' | 'PENDING_REVIEW' | 'ACTIVE' | 'REJECTED' | 'SOLD' | 'EXPIRED' | 'SUSPENDED' | 'ARCHIVED';
export type ItemCondition = 'NEW' | 'LIKE_NEW' | 'GOOD' | 'FAIR' | 'FOR_PARTS';
export type PriceUnit = 'TOTAL' | 'PER_HOUR' | 'PER_DAY' | 'PER_WEEK' | 'PER_MONTH' | 'PER_YEAR' | 'PER_SQM' | 'ON_QUOTE';
export type AttributeType = 'TEXT' | 'NUMBER' | 'SELECT' | 'MULTI_SELECT' | 'BOOLEAN' | 'DATE';
export type AccountType = 'PERSONAL' | 'PROFESSIONAL';
export type OrderStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'IN_DELIVERY' | 'DELIVERED' | 'COMPLETED' | 'DISPUTED';
export type PaymentMethod = 'CASH_ON_DELIVERY' | 'MOBILE_MONEY' | 'BANK_TRANSFER' | 'CARD';
export type PaymentStatus = 'UNPAID' | 'PENDING' | 'PAID' | 'REFUNDED' | 'FAILED';
export type DeliveryMode = 'PICKUP' | 'SELLER_DELIVERY' | 'COURIER';
export type DeliveryStatus = 'OPEN' | 'REQUESTED' | 'ASSIGNED' | 'PICKED_UP' | 'DELIVERED' | 'CANCELLED' | 'FAILED';
export type VehicleType = 'ON_FOOT' | 'BICYCLE' | 'MOTORBIKE' | 'TRICYCLE' | 'CAR' | 'VAN' | 'TRUCK';
export type CourierStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
export type ReviewContext = 'SELLER' | 'BUYER' | 'COURIER' | 'PRO';
export type ReportReason = 'SCAM' | 'FAKE_LISTING' | 'PROHIBITED_ITEM' | 'INAPPROPRIATE' | 'DUPLICATE' | 'WRONG_CATEGORY' | 'WRONG_PRICE' | 'HARASSMENT' | 'OTHER';
export type ReportTarget = 'LISTING' | 'USER' | 'MESSAGE' | 'REVIEW';

export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface Money {
  amount: number;
  currency: string;
  approximate?: boolean;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  tokenType: 'Bearer';
}

export interface Rating {
  average: number;
  count: number;
}

export interface Me {
  trust?: TrustInfo;
  id: string;
  /** null : compte créé avec le seul numéro de téléphone */
  email: string | null;
  hasEmail?: boolean;
  /** un code secret à 6 chiffres est défini (connexion par téléphone) */
  hasPin?: boolean;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
  whatsappNumber: string | null;
  firstName: string | null;
  lastName: string | null;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  jobTitle?: string | null;
  addressLine?: string | null;
  neighborhood?: string | null;
  postalCode?: string | null;
  accountType: AccountType;
  status: string;
  locale: 'fr' | 'en' | 'pt';
  preferredCurrencyCode: string | null;
  countryCode: string | null;
  /** pays auquel le compte est limité (null pour la diaspora) */
  lockedCountryCode?: string | null;
  /** numéro à prouver par WhatsApp avant de publier, écrire ou acheter */
  phoneVerificationRequired?: boolean;
  phoneVerificationAvailable?: boolean;
  /** réponse à un changement de pays qui attend la preuve du nouveau numéro */
  pendingVerification?: { countryCode: string; phone: string };
  cityId: string | null;
  city?: { id: string; name: string } | null;
  showPhone: boolean;
  identityStatus: string;
  rating: Rating;
  roles: string[];
  permissions?: string[];
  shop: { id: string; name: string; slug: string; logoUrl: string | null; isVerified: boolean } | null;
  createdAt: string;
}

/** Score de confiance d'un vendeur (0-100) calculé par le serveur. */
export interface TrustInfo {
  score: number;
  level: 'NEW' | 'GROWING' | 'TRUSTED' | 'EXCELLENT';
  signals: string[];
  /** vérifications que le vendeur peut encore faire (identity | phone | email) */
  todo: string[];
}

export interface PublicUser {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  accountType: AccountType;
  rating: Rating;
  badges: { identityVerified: boolean; emailVerified: boolean; phoneVerified: boolean; proShop: boolean };
  city: { id: string; name: string } | null;
  countryCode: string | null;
  shop: { id: string; name: string; slug: string; logoUrl: string | null; isVerified: boolean } | null;
  memberSince: string;
  lastSeenAt: string | null;
  trust?: TrustInfo;
}

export interface PublicProfile extends PublicUser {
  bio: string | null;
  isOnline: boolean;
  stats: { activeListings: number; soldListings: number; completedSales: number };
  ratingBreakdown: { rating: number; count: number }[];
}

export interface AttributeOption {
  value: string;
  label: string;
}

export interface CategoryAttribute {
  key: string;
  label: string;
  type: AttributeType;
  unit: string | null;
  min: number | null;
  max: number | null;
  isRequired: boolean;
  isFilterable: boolean;
  showOnCard: boolean;
  options: AttributeOption[];
}

export interface CategoryNode {
  id: string;
  parentId: string | null;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  imageUrl: string | null;
  listingTypes: ListingType[];
  minImages: number;
  priceRequired: boolean;
  listingCount: number;
  attributes: CategoryAttribute[];
  children: CategoryNode[];
}

export interface Country {
  code: string;
  name: string;
  dialCode: string;
  flag: string | null;
  currencyCode: string;
  defaultLocale: 'fr' | 'en' | 'pt';
}

export interface City {
  id: string;
  name: string;
  slug: string;
  latitude: number | null;
  longitude: number | null;
  regionId: string | null;
  region: { name: string } | null;
}

export interface Currency {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
  rateToPivot: number | null;
}

export interface Highlight {
  key: string;
  label: string;
  value: unknown;
  display: string;
  type: AttributeType;
}

export type ApplicationStatus = 'SUBMITTED' | 'VIEWED' | 'SHORTLISTED' | 'REJECTED' | 'HIRED' | 'WITHDRAWN';
export interface MyApplication {
  id: string;
  status: ApplicationStatus;
}

/** Ce que voit l'acheteur : « réservé » = commande en cours, pas encore terminée. */
export type Availability = 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'UNAVAILABLE';

export interface ListingCard {
  availability?: Availability;
  id: string;
  reference: string;
  type: ListingType;
  status: ListingStatus;
  title: string;
  price: Money | null;
  displayPrice: Money | null;
  priceUnit: PriceUnit;
  isNegotiable: boolean;
  condition: ItemCondition | null;
  cover: { url: string; thumbUrl: string; width: number | null; height: number | null } | null;
  imagesCount: number;
  category: { id: string; slug: string; name: string; color: string | null; icon: string | null };
  city: { id: string; name: string };
  neighborhood: string | null;
  highlights: Highlight[];
  badges: { featured: boolean; urgent: boolean; delivery: boolean; pro: boolean; verifiedSeller: boolean; verifiedPhone?: boolean };
  seller: { id: string; displayName: string; avatarUrl: string | null; rating: Rating };
  isFavorite: boolean;
  /** Candidature du visiteur (offres d'emploi) : sert au macaron « Candidature envoyée » */
  myApplication?: MyApplication | null;
  distanceKm: number | null;
  stats: { views: number; favorites: number };
  publishedAt: string | null;
  bumpedAt: string;
  expiresAt: string | null;
}

export interface ListingImage {
  id: string;
  url: string;
  thumbUrl: string;
  width: number | null;
  height: number | null;
  roomLabel: string | null;
  caption: string | null;
  position: number;
}

export interface ListingDetail {
  availability?: Availability;
  /** délai de réponse habituel du vendeur, en heures (null : pas assez d'échanges pour le dire) */
  sellerReplyHours?: number | null;
  /** ma dernière commande (non annulée) sur cette annonce */
  myOrder?: { id: string; reference: string; status: OrderStatus } | null;
  id: string;
  reference: string;
  type: ListingType;
  status: ListingStatus;
  title: string;
  description: string;
  price: Money | null;
  displayPrice: Money | null;
  priceUnit: PriceUnit;
  isNegotiable: boolean;
  condition: ItemCondition | null;
  quantity: number;
  attributes: Highlight[];
  rawAttributes?: Record<string, unknown>;
  images: ListingImage[];
  category: { id: string; slug: string; name: string; color: string | null };
  breadcrumb: { id: string; slug: string; name: string }[];
  location: {
    country: { code: string; name: string; flag: string | null };
    city: { id: string; name: string };
    region: { id: string; name: string } | null;
    neighborhood: string | null;
    landmark: string | null;
    latitude: number | null;
    longitude: number | null;
    approximate: boolean;
  };
  seller: PublicUser;
  contact: { allowMessages: boolean; phoneAvailable: boolean; whatsappAvailable: boolean; contactPhone?: string | null; showPhone?: boolean };
  deliveryAvailable: boolean;
  badges: { featured: boolean; urgent: boolean };
  stats: { views: number; favorites: number; contacts?: number };
  isOwner: boolean;
  canDeleteImages?: boolean;
  isFavorite: boolean;
  myApplication?: MyApplication | null;
  moderation?: { rejectionReason: string | null; isFlagged: boolean };
  publishedAt: string | null;
  updatedAt: string;
  expiresAt: string | null;
  soldAt: string | null;
}

export interface Conversation {
  id: string;
  role: 'BUYER' | 'SELLER';
  other: { id: string; displayName: string; avatarUrl: string | null; ratingAvg: number; ratingCount: number; lastSeenAt: string | null; isOnline: boolean; phoneVerified?: boolean };
  listing: {
    id: string;
    reference: string;
    title: string;
    status: ListingStatus;
    availability?: Availability;
    type?: ListingType;
    rootCategorySlug?: string;
    price: Money | null;
    thumbUrl: string | null;
  } | null;
  /** commande de l'acheteur de cette conversation */
  order?: { id: string; status: OrderStatus } | null;
  lastMessage: string | null;
  lastMessageAt: string;
  unread: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  isMine?: boolean;
  type: 'TEXT' | 'IMAGE' | 'OFFER' | 'SYSTEM';
  body: string | null;
  attachmentUrl: string | null;
  offer: { amount: number | null; currency: string | null; status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | null } | null;
  readAt: string | null;
  createdAt: string;
}

export interface PartyMini {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  ratingAvg: number;
  ratingCount: number;
}

export type InspectionPhase = 'IN' | 'OUT';
export interface InspectionPhoto { id: string; phase: InspectionPhase; by: 'OWNER' | 'TENANT'; mine: boolean; zone?: string | null; url: string; thumbUrl?: string; createdAt: string; removable: boolean }
export interface Inspection { max: number; zones?: string[]; suggested?: InspectionPhase; canAdd: Record<InspectionPhase, boolean>; photos: InspectionPhoto[] }

export type DepositStatus = 'HELD' | 'CLAIMED' | 'DISPUTED' | 'TO_SETTLE' | 'SETTLED';

export interface Order {
  id: string;
  /** j'ai déjà laissé mon avis sur cette commande */
  reviewed?: boolean;
  /** colis Occa’Z GO en route : plus d'annulation, réception confirmable */
  parcelInTransit?: boolean;
  /** caution de location gardée par Occa’Z Market (status vide = location pas encore commencée) */
  deposit?: {
    status: DepositStatus | null;
    amount: number;
    retained: number;
    rentalEndsAt: string | null;
    dueAt: string | null;
    claimReason: string | null;
    tenantNote: string | null;
    decisionNote: string | null;
    settledAt: string | null;
  } | null;
  /** vente annulée après un paiement direct : le vendeur doit rembourser */
  refundOwed?: boolean;
  /** annulée toute seule faute de réponse du vendeur */
  expired?: boolean;
  /** heure limite de réponse du vendeur (demande en attente) */
  respondBefore?: string | null;
  /** remise sur place : code / QR */
  handover?: { ready: boolean; done: boolean; attemptsLeft: number; releaseAfter: string | null } | null;
  reference: string;
  role?: 'BUYER' | 'SELLER' | 'STAFF';
  status: OrderStatus;
  listing: { id: string; reference: string; title: string; thumbUrl: string | null };
  buyer: PartyMini;
  seller: PartyMini;
  quantity: number;
  unitPrice: number | null;
  deliveryFee: number | null;
  total: number | null;
  currency: string;
  payment: { method: PaymentMethod; status: PaymentStatus; reference: string | null };
  kind: OrderKind;
  periods: number;
  securityDeposit: number | null;
  /** Paiement depuis l'étranger (diaspora) : pays du payeur, personne sur place, remise par code. */
  remote: {
    payerCountry: string | null;
    onSite: { name: string | null; phone: string | null; relation: string | null } | null;
    payoutAccountSet: boolean;
    handover: { ready: boolean; done: boolean; attemptsLeft: number; releaseAfter: string | null };
  } | null;
  /** Achat protégé : l'argent est gardé par Occa’Z Market jusqu'à la réception. */
  escrow: { status: EscrowStatus | null; platformFee: number | null; sellerReceives: number | null; heldAt: string | null; releasedAt: string | null; payoutAt: string | null; canPay: boolean } | null;
  delivery: {
    mode: DeliveryMode;
    city: { id: string; name: string } | null;
    neighborhood: string | null;
    landmark: string | null;
    phone?: string | null;
    request: { id: string; reference: string; status: DeliveryStatus; courierId: string | null } | null;
  };
  notes: { buyer: string | null; seller: string | null };
  cancelReason: string | null;
  dates: { createdAt: string; acceptedAt: string | null; deliveredAt: string | null; completedAt: string | null; cancelledAt: string | null };
}

export interface CourierProfile {
  id: string;
  user: { id: string; displayName: string; avatarUrl: string | null; lastSeenAt: string | null };
  badges: { phoneVerified: boolean; identityVerified: boolean };
  vehicleType: VehicleType;
  vehiclePlate?: string | null;
  baseCity: { id: string; name: string; countryCode: string };
  zones: { id: string; name: string }[];
  pricing: { basePrice: number | null; pricePerKm: number | null; currency: string };
  bio: string | null;
  isAvailable: boolean;
  status: CourierStatus;
  statusReason?: string | null;
  rating: Rating;
  completedCount: number;
  createdAt: string;
}

export interface Delivery {
  id: string;
  reference: string;
  status: DeliveryStatus;
  order: { id: string; reference: string; status: OrderStatus } | null;
  requester: { id: string; displayName: string; avatarUrl: string | null };
  courier: {
    id: string;
    userId: string;
    displayName: string;
    avatarUrl: string | null;
    vehicleType: VehicleType;
    rating: Rating;
    phone?: string | null;
  } | null;
  pickup: { city: { id: string; name: string }; address: string; latitude: number | null; longitude: number | null; contactPhone?: string };
  dropoff: {
    city: { id: string; name: string };
    address?: string;
    latitude?: number | null;
    longitude?: number | null;
    contactName?: string;
    contactPhone?: string;
  };
  package: { description: string; size: string };
  fee: { proposed: number | null; agreed: number | null; currency: string };
  tracking: { latitude: number | null; longitude: number | null } | null;
  timeline: { status: DeliveryStatus; note: string | null; at: string }[];
  dates: { createdAt: string; scheduledAt: string | null; assignedAt: string | null; pickedUpAt: string | null; deliveredAt: string | null; cancelledAt: string | null };
  cancelReason: string | null;
  confirmationCode?: string;
}

export interface Review {
  id: string;
  rating: number;
  comment: string | null;
  reply: string | null;
  context: ReviewContext;
  createdAt: string;
  author: { id: string; displayName: string; avatarUrl: string | null };
  listing: { id: string; title: string } | null;
}

export interface PendingReview {
  sourceType: 'order' | 'delivery' | 'pro';
  sourceId: string;
  reference: string;
  targetUserId: string;
  context: ReviewContext;
  title?: string;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export interface SavedSearch {
  id: string;
  name: string;
  query: Record<string, unknown>;
  notify: boolean;
  createdAt: string;
}

export interface Talent {
  id: string;
  user: PublicUser;
  headline: string;
  summary: string | null;
  trades: string[];
  skills: string[];
  languages: string[];
  experienceYears: number;
  educationLevel: string | null;
  availability: string | null;
  city: { id: string; name: string; countryCode: string } | null;
  isOpenToWork: boolean;
  isPublic: boolean;
  cvUrl: string | null;
  /** true : l'accès aux CV est réservé aux entreprises abonnées « Recruteur » */
  cvLocked?: boolean;
}

export interface PromotionPlan {
  id: string;
  key: string;
  type: 'FEATURED' | 'BUMP' | 'URGENT';
  name: string;
  description: string | null;
  durationDays: number;
  price: Money;
  displayPrice: Money | null;
}

export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

export type VerificationState = 'NONE' | 'PENDING' | 'VERIFIED' | 'REJECTED';
export type IdentityDocType = 'ID_CARD' | 'PASSPORT' | 'DRIVING_LICENSE' | 'RESIDENCE_PERMIT';
export type BusinessDocType = 'RCCM' | 'TAX_ID' | 'TRADE_LICENSE' | 'ADDRESS_PROOF' | 'OTHER';

export interface VerificationInfo {
  required: boolean;
  identity: {
    status: VerificationState;
    documentType: string | null;
    rejectionReason: string | null;
    submittedAt: string | null;
    requireSelfie: boolean;
    /** code à écrire sur une feuille pour le selfie (change chaque jour) */
    challengeCode: string;
  };
  business: {
    required: boolean;
    documents: { id: string; docType: BusinessDocType; number: string | null; status: VerificationState; rejectionReason: string | null; createdAt: string }[];
  };
}

export interface BillingConfig {
  freeMode: boolean;
  free: { promotions: boolean; proAccounts: boolean; recruiters: boolean; delivery: boolean; escrow: boolean; ads: boolean };
  deliveryCommissionPct: number;
  paymentInstructions: Record<string, { number: string; holder: string }>;
  adsEnabled: boolean;
  /** Paiement automatique (CinetPay) proposé ET configuré côté serveur. */
  onlinePayment: boolean;
  onlinePaymentConfigured: boolean;
  escrow: { enabled: boolean; commissionPct: number };
  trialDays: number;
  referralCredits: number;
  adsSelfService: { enabled: boolean; pricePerDay: Record<string, number>; currency: string; maxDays: number; free: boolean };
}

export interface SubscriptionPlan {
  id: string;
  key: string;
  kind: 'PRO' | 'RECRUITER' | 'BOOST_PACK';
  name: string;
  description: string | null;
  durationDays: number;
  maxActiveListings: number | null;
  includedBoosts: number;
  price: Money;
  displayPrice: Money | null;
}

export interface Entitlements {
  pro: { free: boolean; active: boolean; endsAt: string | null };
  recruiter: { free: boolean; active: boolean; endsAt: string | null };
  maxActiveListings: number;
  boostCredits: number;
  trial: { days: number; available: boolean };
}

export interface MySubscription {
  id: string;
  status: 'PENDING_PAYMENT' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  kind: 'PRO' | 'RECRUITER' | 'BOOST_PACK';
  planName: string;
  amount: Money;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
}

export type AdPlacement = 'HOME_TOP' | 'SEARCH_TOP' | 'LISTING_BOTTOM' | 'FEED_INLINE';
export interface AdBanner {
  id: string;
  title: string;
  advertiser: string;
  imageUrl: string;
  hasLink: boolean;
}

export type EscrowStatus = 'HELD' | 'RELEASED' | 'PAID_OUT' | 'REFUNDED';

/** Paiement en ligne initié (CinetPay). */
export interface PaymentInit {
  id: string;
  paymentUrl: string | null;
  amount: number;
  currency: string;
  provider?: PayProvider;
  channel?: PayChannel;
  transfer?: TransferInfo | null;
}
export type PayinStatus = 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
export interface PaymentState {
  id: string;
  status: PayinStatus;
  purpose: 'PROMOTION' | 'SUBSCRIPTION' | 'ORDER' | 'AD';
  targetId: string;
  amount: number;
  currency: string;
  paymentUrl: string | null;
  orderId?: string | null;
  provider?: PayProvider;
  channel?: PayChannel | null;
  transfer?: TransferInfo | null;
}

export type OrderKind = 'PURCHASE' | 'RENTAL' | 'RESERVATION';
export type PayChannel = 'CARD' | 'MOBILE_MONEY' | 'BANK_TRANSFER';
export type PayProvider = 'cinetpay' | 'stripe' | 'manual';
export type PayoutMethod = 'ORANGE_MONEY' | 'MTN_MOMO' | 'WAVE' | 'MOOV_MONEY' | 'BANK' | 'OTHER';

export interface TransferInfo {
  reference: string;
  amount: number;
  currency: string;
  expiresAt: string | null;
  declared: boolean;
  bank: Record<string, string>;
}

/** Pays depuis lesquels on peut payer (pack pays ouvert). */
export interface PayerCountry { code: string; name: string; flag: string | null; dialCode: string; currencyCode: string; payChannels: PayChannel[] }

export interface PayOption {
  channel: PayChannel;
  provider: PayProvider | null;
  available: boolean;
  reason?: 'providerMissing' | 'bankMissing' | 'currencyUnsupported';
  currency: string;
  total: number;
  converted: number;
  fee: number;
  fxRate: number;
}

export interface PayEstimate {
  available: boolean;
  kind: OrderKind;
  payerCountry: string;
  base: { amount: number; currency: string };
  reservationPct: number;
  options: Pick<PayOption, 'channel' | 'available' | 'currency' | 'total' | 'fee' | 'fxRate'>[];
}

export interface OrderPayOptions {
  orderId: string;
  reference: string;
  canPay: boolean;
  payerCountry: string;
  base: { amount: number; currency: string };
  options: PayOption[];
  kycRequired: boolean;
  identityStatus: string;
  quoteValidMinutes: number;
  limits: { minPivot: number; maxPivot: number };
}

export interface HandoverInfo {
  orderId: string;
  code: string | null;
  ready: boolean;
  done: boolean;
  releaseAfter: string | null;
  onSite: { name: string | null; phone: string | null; relation: string | null };
}

export interface PayoutAccount {
  id: string;
  method: PayoutMethod;
  countryCode: string | null;
  holderName: string;
  phone: string | null;
  bankName: string | null;
  iban: string | null;
  isDefault: boolean;
}

export interface PackInfo {
  code: string;
  name: string;
  flag: string | null;
  currencyCode: string;
  payFromEnabled: boolean;
  payToEnabled: boolean;
  chargeCurrency: string;
  payChannels: PayChannel[];
  payoutMethods: PayoutMethod[];
  reservationPct: number;
  diasporaFeePct: number;
  legal: { entity: string | null; authority: string | null; mediator: string | null; addendum: string | null };
}

export interface ReferralInfo { enabled: boolean; code: string | null; rewardCredits: number; invited: number; rewarded: number; boostCredits: number; alreadyReferred: boolean }
export interface PromoQuote { code: string; discount: number; finalAmount: number; currency: string }

export interface StatTotals { views: number; contacts: number; favorites: number; phoneReveals: number }
export interface SellerStats {
  detailed: boolean;
  days: number;
  activeListings: number;
  lifetime: { views: number; favorites: number; contacts: number };
  totals: StatTotals;
  trend: { views: number | null; contacts: number | null; favorites: number | null };
  conversionPct: number;
  series: { day: string; views: number; contacts: number; favorites: number }[];
  top: { id: string; title: string; views: number; contacts: number; favorites: number }[];
}

export type MyAdStatus = 'PENDING_PAYMENT' | 'PENDING_REVIEW' | 'ACTIVE' | 'REJECTED';
export interface MyAd {
  id: string;
  title: string;
  placement: AdPlacement;
  status: MyAdStatus;
  rejectionReason: string | null;
  imageUrl: string;
  startsAt: string;
  endsAt: string;
  impressions: number;
  clicks: number;
  price: { amount: number | null; currency: string | null } | null;
}

// ---------------------------------------------------------------- fiches métiers (artisans)
export type ProAvailability = 'AVAILABLE_NOW' | 'THIS_WEEK' | 'BUSY';
export type ProPriceUnit = 'HOUR' | 'DAY' | 'JOB' | 'SQM' | 'QUOTE';
export type ProUrgency = 'URGENT' | 'THIS_WEEK' | 'FLEXIBLE';
export type ProProfileStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'PAUSED' | 'REJECTED' | 'SUSPENDED';
export type ProRequestStatus = 'OPEN' | 'HIRED' | 'CANCELLED' | 'EXPIRED';
export type ProTargetStatus = 'SENT' | 'VIEWED' | 'ACCEPTED' | 'QUOTED' | 'DECLINED' | 'HIRED' | 'NOT_RETAINED' | 'EXPIRED' | 'WITHDRAWN';

export interface TradeNode {
  id: string;
  key: string;
  name: string;
  icon: string;
  count: number;
  suggestedSkills: string[];
  suggestedServices: string[];
}
export interface TradeGroup {
  id: string;
  key: string;
  name: string;
  icon: string;
  count: number;
  trades: TradeNode[];
}

export interface ProCard {
  id: string;
  userId: string;
  businessName: string | null;
  headline: string;
  user: { id: string; displayName: string; avatarUrl: string | null; identityVerified: boolean; phoneVerified?: boolean; memberSince: string; lastSeenAt: string | null };
  trade: { id: string; key: string; name: string; icon: string };
  yearsExperience: number;
  city: { id: string; name: string } | null;
  countryCode: string;
  neighborhood: string | null;
  price: { from: number | null; unit: ProPriceUnit; currency: string };
  availability: ProAvailability;
  emergency: boolean;
  travels: boolean;
  skills: string[];
  rating: { average: number; count: number };
  stats: { responseRate: number; avgResponseMinutes: number | null; hired: number };
  cover: string | null;
  photoCount: number;
  featured: boolean;
}

export interface ProPhotoItem { id: string; url: string; thumbUrl: string; caption: string | null; position?: number }
export interface ProExperienceItem { id?: string; title: string; company: string | null; description: string | null; startYear: number; endYear: number | null }
export interface ProCertificationItem { id?: string; name: string; issuer: string | null; year: number | null }

export interface ProDetail extends ProCard {
  about: string;
  services: string[];
  languages: string[];
  teamSize: number;
  ownTools: boolean;
  serviceRadiusKm: number | null;
  availabilityNote: string | null;
  extraTrades: { id: string; key: string; name: string; icon: string }[];
  photos: ProPhotoItem[];
  experiences: ProExperienceItem[];
  certifications: ProCertificationItem[];
  reviews: { id: string; rating: number; comment: string | null; reply: string | null; createdAt: string; author: { id: string; displayName: string; avatarUrl: string | null } }[];
  status: ProProfileStatus;
}

export type CompletenessKey = 'trade' | 'headline' | 'about' | 'city' | 'skills' | 'photos' | 'experiences' | 'price' | 'whatsapp' | 'languages' | 'certifications' | 'avatar';

export interface MyProProfile extends ProDetail {
  businessName: string | null;
  whatsapp: string | null;
  currencyCode: string;
  extraTradeIds: string[];
  rejectionReason: string | null;
  awaitingIdentity: boolean;
  publishedAt: string | null;
  completeness: { score: number; missing: CompletenessKey[]; canPublish: boolean };
  stats: { views: number; requests: number; responded: number; hired: number; responseRate: number; avgResponseMinutes: number | null };
}

export interface MyProResponse {
  profile: MyProProfile | null;
  pendingRequests: number;
  identityStatus: string | null;
  defaults?: { countryCode: string | null; cityId: string | null };
}

export interface ProProfileInput {
  primaryTradeId: string;
  extraTradeIds?: string[];
  headline: string;
  about: string;
  businessName?: string;
  yearsExperience?: number;
  teamSize?: number;
  countryCode: string;
  cityId?: string;
  neighborhood?: string;
  serviceRadiusKm?: number;
  travels?: boolean;
  emergency?: boolean;
  ownTools?: boolean;
  priceFrom?: number;
  priceUnit?: ProPriceUnit;
  currencyCode?: string;
  availability?: ProAvailability;
  availabilityNote?: string;
  languages?: string[];
  skills?: string[];
  services?: string[];
  whatsapp?: string;
  experiences?: { title: string; company?: string; description?: string; startYear: number; endYear?: number }[];
  certifications?: { name: string; issuer?: string; year?: number }[];
}

export interface ProListParams {
  tradeId?: string;
  countryCode?: string;
  cityId?: string;
  q?: string;
  availability?: ProAvailability;
  emergency?: boolean;
  verifiedOnly?: boolean;
  minRating?: number;
  sort?: 'relevance' | 'rating' | 'experience' | 'recent' | 'responsive' | 'price';
  page?: number;
  limit?: number;
}

export interface ProRequestCounts { total: number; waiting: number; accepted: number; quoted: number; declined: number; hired: number }

export interface ProRequestSummary {
  id: string;
  reference: string;
  title: string;
  status: ProRequestStatus;
  urgency: ProUrgency;
  trade: { id: string; key: string; name: string; icon: string };
  city: { id: string; name: string } | null;
  createdAt: string;
  expiresAt: string;
  counts: ProRequestCounts;
}

export interface ProRequestTargetView {
  id: string;
  status: ProTargetStatus;
  respondedAt: string | null;
  viewedAt: string | null;
  responseMessage: string | null;
  quote: { amount: number; currency: string } | null;
  conversationId: string | null;
  whatsapp: string | null;
  canReview: boolean;
  reviewed: boolean;
  pro: ProCard;
}

export interface ProRequestDetail extends ProRequestSummary {
  description: string;
  countryCode: string;
  neighborhood: string | null;
  budgetMax: number | null;
  currencyCode: string | null;
  photoUrls: string[];
  hiredTargetId: string | null;
  targets: ProRequestTargetView[];
}

export interface ProRequestInput {
  tradeId: string;
  title: string;
  description: string;
  urgency?: ProUrgency;
  countryCode: string;
  cityId?: string;
  neighborhood?: string;
  budgetMax?: number;
  currencyCode?: string;
  photoUrls?: string[];
  profileIds: string[];
}

export interface ProInboxItem {
  id: string;
  status: ProTargetStatus;
  createdAt: string;
  respondedAt: string | null;
  responseMessage: string | null;
  quote: { amount: number; currency: string } | null;
  conversationId: string | null;
  request: {
    id: string;
    reference: string;
    title: string;
    description: string;
    status: ProRequestStatus;
    urgency: ProUrgency;
    trade: { id: string; key: string; name: string; icon: string };
    city: { id: string; name: string } | null;
    neighborhood: string | null;
    budgetMax: number | null;
    currencyCode: string | null;
    photoUrls: string[];
    expiresAt: string;
    client: { id: string; displayName: string; avatarUrl: string | null; rating: { average: number; count: number }; identityVerified: boolean; phoneVerified?: boolean; memberSince: string };
  };
}

export type PhoneCheckMode = 'user_sends' | 'business_sends';

export interface PhoneSession {
  status: 'waiting' | 'verified';
  id: string;
  mode: PhoneCheckMode;
  phone: string;
  countryCode: string | null;
  /** mode gratuit : ce que l'utilisateur envoie sur WhatsApp */
  code?: string;
  message?: string;
  link?: string;
  businessNumber?: string;
  /** mode payant : délai avant un nouvel envoi */
  resendSeconds?: number;
  user?: Me;
}

export interface PhoneStatus {
  status: 'waiting' | 'verified' | 'expired' | 'taken';
  mismatchPhone?: string | null;
  needsContact?: boolean;
  user?: Me;
}

/** Ce numéro a-t-il un compte, et un code secret ? */
export interface PhoneCheck {
  exists: boolean;
  hasPin: boolean;
  phone: string;
}

/** Preuve d'un numéro par WhatsApp avant la création du compte (ou un nouveau code secret). */
export interface PhoneChallenge {
  status: 'waiting';
  id: string;
  mode: PhoneCheckMode;
  phone: string;
  expiresAt: string;
  /** mode gratuit : ce que la personne envoie sur WhatsApp */
  code?: string;
  message?: string;
  link?: string;
  businessNumber?: string;
  /** mode payant : délai avant un nouvel envoi */
  resendSeconds?: number;
}

export interface PhoneChallengeStatus {
  status: 'waiting' | 'verified' | 'expired' | 'taken';
  mismatchPhone?: string | null;
  needsContact?: boolean;
}
