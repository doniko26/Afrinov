export type Lang = 'fr' | 'en' | 'pt';

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  tokenType: 'Bearer';
}

export interface Me {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  locale: Lang;
  status: string;
  permissions: string[];
  roles?: string[];
  /** Champs du profil complet (GET /me) */
  emailVerified?: boolean;
  phone?: string | null;
  phoneVerified?: boolean;
  whatsappNumber?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  bio?: string | null;
  jobTitle?: string | null;
  addressLine?: string | null;
  neighborhood?: string | null;
  postalCode?: string | null;
  countryCode?: string | null;
  cityId?: string | null;
  city?: { id: string; name: string } | null;
  roleDetails?: { key: string; name: string }[];
  hasPassword?: boolean;
  googleLinked?: boolean;
  lastLoginAt?: string | null;
  createdAt?: string;
}

export interface SessionRow {
  id: string;
  family: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  expiresAt: string;
  current: boolean;
}

export interface ActivityRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface GeoCountry {
  code: string;
  name: string;
  flag: string | null;
  dialCode: string;
}
export interface GeoCity {
  id: string;
  name: string;
}

export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export type Localized = Partial<Record<Lang, string>>;
export interface Money {
  amount: number;
  currency: string;
}

export type UserStatus = 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED' | 'BANNED' | 'DELETED';
export type Verification = 'NONE' | 'PENDING' | 'VERIFIED' | 'REJECTED';
export type ListingStatus = 'DRAFT' | 'PENDING_REVIEW' | 'ACTIVE' | 'REJECTED' | 'SOLD' | 'EXPIRED' | 'SUSPENDED' | 'ARCHIVED';
export type ListingType = 'SALE' | 'RENT' | 'SERVICE' | 'JOB_OFFER' | 'JOB_SEEKING' | 'WANTED';
export type OrderStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED' | 'IN_DELIVERY' | 'DELIVERED' | 'COMPLETED' | 'DISPUTED';
export type DeliveryStatus = 'OPEN' | 'REQUESTED' | 'ASSIGNED' | 'PICKED_UP' | 'DELIVERED' | 'CANCELLED' | 'FAILED';
export type CourierStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
export type ReportStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';
export type PromotionStatus = 'PENDING_PAYMENT' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';

export interface AdminUser {
  id: string;
  email: string;
  phone: string | null;
  displayName: string;
  avatarUrl: string | null;
  accountType: 'PERSONAL' | 'PROFESSIONAL';
  status: UserStatus;
  statusReason: string | null;
  suspendedUntil: string | null;
  countryCode: string | null;
  ratingAvg: number;
  ratingCount: number;
  identityStatus: Verification;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  roles: string[];
  _count: { listings: number; reportsAgainst: number; buyerOrders: number; sellerOrders: number };
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  ip?: string | null;
  createdAt: string;
  actor: { id: string; displayName: string; email: string } | null;
}

export interface AdminUserDetail extends Omit<AdminUser, '_count'> {
  firstName: string | null;
  lastName: string | null;
  bio: string | null;
  jobTitle: string | null;
  addressLine: string | null;
  neighborhood: string | null;
  postalCode: string | null;
  city: { id: string; name: string } | null;
  whatsappNumber: string | null;
  hasPassword: boolean;
  activeSessions: number;
  listingsByStatus: Record<string, number>;
  shop: { id: string; name: string; isVerified: boolean } | null;
  courierProfile: { id: string; status: CourierStatus } | null;
  identityDocuments: { id: string; documentType: string; challengeCode: string | null; status: Verification; createdAt: string; reviewedAt: string | null; rejectionReason: string | null; frontKey: string | null; backKey: string | null; selfieKey: string | null }[];
  _count: { listings: number; reportsAgainst: number; reportsMade: number; buyerOrders: number; sellerOrders: number; reviewsReceived: number };
  recentAudit: AuditEntry[];
}

export interface Dashboard {
  periodDays: number;
  users: { byStatus: Record<string, number>; new: number; online: number; suspended: number };
  listings: { byStatus: Record<string, number>; new: number; byCountry: Record<string, number>; topCategories: { categoryId: string; name: string; count: number }[] };
  orders: { byStatus: Record<string, number>; completedVolume: { currency: string; total: number; count: number }[] };
  todo: { openReports: number; pendingCouriers: number; pendingIdentity: number; pendingPromotions: number; pendingListings: number };
  daily: { day: string; users: number; listings: number }[];
}

export interface ReviewInfo {
  status: Verification;
  reviewedAt: string | null;
  reviewedByName?: string | null;
  rejectionReason: string | null;
}

export interface IdentityDoc extends ReviewInfo {
  id: string;
  documentType: string;
  frontKey: string | null;
  backKey: string | null;
  selfieKey: string | null;
  challengeCode: string | null;
  checklist: Record<string, boolean> | null;
  createdAt: string;
  user: { id: string; displayName: string; email: string; firstName: string | null; lastName: string | null; countryCode: string | null };
}

export interface BusinessDoc extends ReviewInfo {
  id: string;
  docType: string;
  number: string | null;
  hasFile: boolean;
  createdAt: string;
  user: { id: string; displayName: string; email: string; firstName: string | null; lastName: string | null; countryCode: string | null; identityStatus: Verification; shop: { name: string; legalId: string | null } | null };
}

export type PlanKind = 'PRO' | 'RECRUITER' | 'BOOST_PACK';
export interface SubscriptionPlanRow {
  id: string;
  key: string;
  kind: PlanKind;
  name: Localized;
  description: Localized | null;
  durationDays: number;
  price: string | number;
  currencyCode: string;
  maxActiveListings: number | null;
  includedBoosts: number;
  isActive: boolean;
  sortOrder: number;
}

export interface PaymentRow {
  kind: 'PROMOTION' | 'SUBSCRIPTION';
  id: string;
  status: string;
  amount: number;
  currencyCode: string;
  paymentMethod: string | null;
  paymentReference: string | null;
  createdAt: string;
  endsAt: string | null;
  planName: Localized;
  planType: string;
  user: { id: string; displayName: string; email: string };
  listing: { id: string; title: string; reference: string } | null;
}

export interface RevenueSummary {
  byCurrency: { currency: string; promotions: number; subscriptions: number; ads: number; deliveryCommission: number; escrow: number; total: number }[];
  pendingPayments: number;
  activeSubscriptions: number;
  config: Record<string, unknown>;
}

export type AdPlacement = 'HOME_TOP' | 'SEARCH_TOP' | 'LISTING_BOTTOM' | 'FEED_INLINE';
export type AdStatus = 'PENDING_PAYMENT' | 'PENDING_REVIEW' | 'ACTIVE' | 'REJECTED';
export interface AdRow {
  id: string;
  title: string;
  advertiser: string;
  contact: string | null;
  imageUrl: string;
  targetUrl: string | null;
  placement: AdPlacement;
  countryCode: string | null;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
  priceAmount: number | null;
  currencyCode: string | null;
  notes: string | null;
  impressions: number;
  clicks: number;
  status: AdStatus;
  rejectionReason: string | null;
  owner?: { id: string; displayName: string; email: string } | null;
}

/** Ce qui empêche un brouillon d'être publié. */
export type DraftIssue = { code: 'photos'; count: number } | { code: 'price' } | { code: 'attribute'; attr: string };

export interface AdminListing {
  id: string;
  reference: string;
  type: ListingType;
  status: ListingStatus;
  title: string;
  price: Money | null;
  cover: { url: string; thumbUrl: string } | null;
  imagesCount: number;
  category: { id: string; slug: string; name: string; color: string | null; icon: string | null };
  city: { id: string; name: string } | null;
  seller: { id: string; displayName: string; avatarUrl: string | null; rating: { average: number; count: number } };
  stats: { views: number; favorites: number };
  isFlagged: boolean;
  reportCount: number;
  rejectionReason: string | null;
  draftIssues?: DraftIssue[];
  createdAt?: string;
}

export interface AdminListingDetail {
  id: string;
  reference: string;
  type: ListingType;
  status: ListingStatus;
  title: string;
  description: string;
  price: Money | null;
  priceUnit: string;
  isNegotiable: boolean;
  condition: string | null;
  quantity: number;
  attributes: { key: string; label: string; display: string; type: string }[];
  images: { id: string; url: string; thumbUrl: string; width: number | null; height: number | null; roomLabel: string | null; caption: string | null; position: number }[];
  category: { id: string; slug: string; name: string; color: string | null };
  breadcrumb: { id: string; slug: string; name: string }[];
  location: {
    country: { code: string; name: string; flag: string | null };
    city: { id: string; name: string };
    region: { id?: string; name?: string } | string | null;
    neighborhood: string | null;
    landmark: string | null;
    latitude: number | null;
    longitude: number | null;
  };
  seller: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    accountType: string;
    rating: { average: number; count: number };
    badges: { identityVerified: boolean; emailVerified: boolean; phoneVerified: boolean; proShop: boolean };
    city: string | null;
    memberSince: string;
  };
  contact: { allowMessages: boolean; phoneAvailable: boolean; whatsappAvailable: boolean };
  deliveryAvailable: boolean;
  badges: { featured: boolean; urgent: boolean };
  stats: { views: number; favorites: number; contacts?: number };
  moderation: { rejectionReason: string | null; isFlagged: boolean; flagReasons?: string[]; reportCount: number; openReports: number; draftIssues?: DraftIssue[] };
  publishedAt: string | null;
  updatedAt: string | null;
  expiresAt: string | null;
  soldAt: string | null;
}

export interface Report {
  id: string;
  targetType: 'LISTING' | 'USER' | 'MESSAGE' | 'REVIEW';
  reason: string;
  details: string | null;
  status: ReportStatus;
  resolution: string | null;
  createdAt: string;
  reporter: { id: string; displayName: string };
  reportedUser: { id: string; displayName: string; status: UserStatus } | null;
  listing: { id: string; reference: string; title: string; status: ListingStatus } | null;
  message: { id: string; body: string | null; attachmentUrl: string | null; createdAt: string } | null;
  review: { id: string; rating: number; comment: string | null } | null;
}

export interface AdminReview {
  id: string;
  rating: number;
  comment: string | null;
  context: 'SELLER' | 'BUYER' | 'COURIER';
  isHidden: boolean;
  createdAt: string;
  author: { id: string; displayName: string; avatarUrl: string | null };
  target: { id: string; displayName: string };
  listing: { id: string; title: string } | null;
}

export interface Courier {
  id: string;
  user: { id: string; displayName: string; avatarUrl: string | null; lastSeenAt: string | null };
  badges: { phoneVerified: boolean; identityVerified: boolean };
  vehicleType: string;
  vehiclePlate?: string | null;
  baseCity: { id: string; name: string; countryCode: string };
  zones: { id: string; name: string }[];
  pricing: { basePrice: number | null; pricePerKm: number | null; currency: string };
  bio: string | null;
  isAvailable: boolean;
  status: CourierStatus;
  statusReason?: string | null;
  rating: { average: number; count: number };
  completedCount: number;
  createdAt: string;
}

export interface Delivery {
  id: string;
  reference: string;
  status: DeliveryStatus;
  order: { id: string; reference: string; status: OrderStatus } | null;
  requester: { id: string; displayName: string };
  courier: { id: string; userId: string; displayName: string; vehicleType: string } | null;
  pickup: { city: { id: string; name: string }; address: string };
  dropoff: { city: { id: string; name: string }; address?: string };
  package: { description: string; size: string };
  fee: { proposed: number | null; agreed: number | null; currency: string };
  dates: { createdAt: string; deliveredAt: string | null };
  cancelReason: string | null;
}

export interface Order {
  id: string;
  reference: string;
  status: OrderStatus;
  listing: { id: string; reference: string; title: string; thumbUrl: string | null };
  buyer: { id: string; displayName: string };
  seller: { id: string; displayName: string };
  quantity: number;
  total: number | null;
  currency: string;
  payment: { method: string; status: string; reference: string | null };
  delivery: { mode: string; city: { id: string; name: string } | null };
  cancelReason: string | null;
  dates: { createdAt: string; completedAt: string | null };
}

export interface CategoryRow {
  id: string;
  parentId: string | null;
  slug: string;
  name: Localized;
  description: Localized | null;
  icon: string | null;
  color: string | null;
  listingTypes: ListingType[];
  minImages: number;
  priceRequired: boolean;
  isActive: boolean;
  sortOrder: number;
  listingCount: number;
  attributes: AttributeRow[];
}

export interface AttributeRow {
  id?: string;
  key: string;
  label: Localized;
  type: 'TEXT' | 'NUMBER' | 'SELECT' | 'MULTI_SELECT' | 'BOOLEAN' | 'DATE';
  options?: { value: string; label: Localized }[] | null;
  unit?: string | null;
  min?: number | null;
  max?: number | null;
  isRequired: boolean;
  isFilterable: boolean;
  showOnCard: boolean;
  sortOrder: number;
}

export interface CountryRow {
  code: string;
  name: string;
  names: Localized;
  dialCode: string;
  flag: string | null;
  currencyCode: string;
  defaultLocale?: Lang;
  phoneRegex?: string | null;
  isActive: boolean;
  sortOrder: number;
  _count?: { cities: number };
}

export interface CityRow {
  id: string;
  name: string;
  slug: string;
  latitude: number | null;
  longitude: number | null;
  regionId: string | null;
  region: { name: string } | null;
  isActive: boolean;
  sortOrder: number;
  _count: { listings: number };
}

export interface CurrencyRow {
  code: string;
  names: Localized;
  symbol: string;
  decimals: number;
  isActive: boolean;
  isPivot: boolean;
  rateToPivot: number | null;
  rateUpdatedAt: string | null;
  rateSource: string | null;
}

export interface PromotionPlan {
  id: string;
  key: string;
  type: 'FEATURED' | 'BUMP' | 'URGENT';
  name: Localized;
  description: Localized | null;
  durationDays: number;
  price: string | number;
  currencyCode: string;
  isActive: boolean;
  sortOrder: number;
}

export interface PromotionRow {
  id: string;
  status: PromotionStatus;
  paymentMethod?: string;
  createdAt: string;
  startsAt: string | null;
  endsAt: string | null;
  plan: PromotionPlan;
  listing: { id: string; title: string; reference: string };
  user: { id: string; displayName: string; email: string };
}

export interface BannedTerm {
  id: string;
  term: string;
  action: 'FLAG' | 'REJECT';
  isActive: boolean;
  createdAt: string;
}

export interface RoleRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  usersCount: number;
  permissions: string[];
}

export interface PermissionRow {
  id: string;
  key: string;
  group: string;
  description: string;
}

export interface SettingRow {
  key: string;
  value: unknown;
  description: string | null;
  isPublic: boolean;
  updatedAt: string | null;
  isDefault: boolean;
}

export interface PayinRow {
  id: string;
  purpose: 'PROMOTION' | 'SUBSCRIPTION' | 'ORDER' | 'AD';
  targetId: string;
  transactionId: string;
  amount: number;
  currencyCode: string;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
  method: string | null;
  failureReason: string | null;
  paidAt: string | null;
  createdAt: string;
  provider?: string | null;
  channel?: string | null;
  declaredAt?: string | null;
  proofRef?: string | null;
  expiresAt?: string | null;
  payerCountryCode?: string | null;
  user: { id: string; displayName: string; email: string };
}
export interface PayinsPage extends Paginated<PayinRow> {
  paidTotals: { currency: string; amount: number; count: number }[];
  configured: boolean;
  providers?: unknown;
  transfersToConfirm?: number;
}

export interface InspectionPhoto { id: string; phase: 'IN' | 'OUT'; by: 'OWNER' | 'TENANT'; zone?: string | null; url: string; thumbUrl?: string; createdAt: string }
export type EscrowView = 'held' | 'payout' | 'refund' | 'dispute' | 'deposit' | 'done';
export interface EscrowOrder {
  id: string;
  reference: string;
  status: string;
  listing: { id: string; reference: string; title: string; thumbUrl: string | null };
  buyer: { id: string; displayName: string };
  seller: { id: string; displayName: string };
  total: number;
  currency: string;
  escrow: { status: string | null; platformFee: number; sellerReceives: number; heldAt: string | null; releasedAt: string | null; payoutAt: string | null } | null;
  buyerContact: string | null;
  sellerContact: string | null;
  payoutReference: string | null;
  refundReference: string | null;
  dates: { createdAt: string };
  kind?: 'PURCHASE' | 'RENTAL' | 'RESERVATION';
  securityDeposit?: number | null;
  deposit?: {
    status: 'HELD' | 'CLAIMED' | 'DISPUTED' | 'TO_SETTLE' | 'SETTLED' | null;
    amount: number;
    retained: number;
    claimReason: string | null;
    tenantNote: string | null;
    decisionNote: string | null;
    rentalEndsAt: string | null;
  } | null;
  diaspora?: {
    payerCountry: string | null;
    payoutAccount: { method: string; holderName: string; phone: string | null; bankName: string | null; iban: string | null; countryCode: string | null } | null;
    paid: { provider: string | null; channel: string | null; amount: number | null; currency: string; fxRate: number | null; fee: number | null } | null;
  } | null;
}
export interface EscrowPage extends Paginated<EscrowOrder> {
  summary: {
    held: { currency: string; amount: number; count: number }[];
    toPayout: { currency: string; amount: number; fees: number; count: number }[];
    toRefund: number;
    disputes: number;
    deposits: number;
  };
}

export interface PromoCodeRow {
  id: string;
  code: string;
  kind: 'PERCENT' | 'FIXED' | 'BOOST_CREDITS';
  value: number;
  currencyCode: string | null;
  maxUses: number | null;
  usedCount: number;
  perUserLimit: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  note: string | null;
}

export interface FunnelData {
  days: number;
  kpis: { newUsers: number; newListings: number; orders: number; paidPayments: number };
  funnel: { name: string; events: number; users: number }[];
  errors: { source: string; message: string; path: string | null; count: number; lastAt: string; platform: string | null }[];
}

// ---------- Packs pays (diaspora)
export type PackStatus = 'DRAFT' | 'ACTIVE' | 'SUSPENDED';
export type EscrowMode = 'DISABLED' | 'PLATFORM' | 'PROVIDER';
export type PayChannel = 'CARD' | 'MOBILE_MONEY' | 'BANK_TRANSFER';
export interface ComplianceItem { key: string; done: boolean; note?: string }
export interface PackView {
  countryCode: string;
  implicit: boolean;
  status: PackStatus;
  listingEnabled: boolean;
  residenceEnabled: boolean;
  payFromEnabled: boolean;
  payToEnabled: boolean;
  chargeCurrency: string | null;
  payChannels: PayChannel[];
  provider: string | null;
  payoutMethods: string[];
  escrowMode: EscrowMode;
  minPaymentPivot: number;
  maxPaymentPivot: number;
  kycThresholdPivot: number;
  diasporaFeePct: number;
  fxMarkupPct: number;
  reservationPct: number;
  identityToPublish: boolean | null;
  selfieRequired: boolean | null;
  businessDocsRequired: boolean | null;
  legal: { entity?: string; authority?: string; mediator?: string; addendum?: Partial<Record<Lang, string>> };
  compliance: ComplianceItem[];
  notes: string | null;
  activatedAt: string | null;
  pending: string[];
}
export interface PackListRow {
  country: { code: string; name: string; flag: string | null; currencyCode: string; dialCode: string; isActive: boolean; listings: number; users: number };
  pack: PackView;
}
export interface PackDetail {
  country: { code: string; name: string; flag: string | null; currencyCode: string; dialCode: string };
  pack: PackView;
  complianceLabels: Record<string, string>;
}


/* ---------------------------------------------------------------- Fiches métiers */
export type ProProfileStatus = 'DRAFT' | 'PENDING_REVIEW' | 'PUBLISHED' | 'PAUSED' | 'REJECTED' | 'SUSPENDED';
export interface AdminProRow {
  id: string;
  status: ProProfileStatus;
  headline: string;
  about: string;
  businessName: string | null;
  isFlagged: boolean;
  flagReasons: string[];
  awaitingIdentity: boolean;
  rejectionReason: string | null;
  featuredUntil: string | null;
  publishedAt: string | null;
  createdAt: string;
  countryCode: string;
  city: { id: string; name: string } | null;
  trade: { id: string; key: string; name: Localized };
  user: { id: string; displayName: string; email: string; avatarUrl: string | null; identityStatus: string; status: string };
  photos: number;
  requests: number;
  hired: number;
  rating: { average: number; count: number };
}
export type AdminProList = Paginated<AdminProRow> & { counts: Partial<Record<ProProfileStatus, number>> };

export type LocalizedList = Partial<Record<Lang, string[]>>;
export interface AdminTrade {
  id: string;
  key: string;
  parentId: string | null;
  name: Localized;
  icon: string;
  suggestedSkills: LocalizedList | null;
  suggestedServices: LocalizedList | null;
  sortOrder: number;
  isActive: boolean;
  profileCount: number;
  requestCount: number;
}
