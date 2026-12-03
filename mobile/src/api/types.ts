/** Types des réponses de l'API AFRINOV (miroir des "presenters" du backend). */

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
export type ReviewContext = 'SELLER' | 'BUYER' | 'COURIER';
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
  id: string;
  email: string;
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
  cityId: string | null;
  showPhone: boolean;
  identityStatus: string;
  rating: Rating;
  roles: string[];
  permissions?: string[];
  shop: { id: string; name: string; slug: string; logoUrl: string | null; isVerified: boolean } | null;
  createdAt: string;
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

export interface ListingCard {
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
  badges: { featured: boolean; urgent: boolean; delivery: boolean; pro: boolean; verifiedSeller: boolean };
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
  other: { id: string; displayName: string; avatarUrl: string | null; ratingAvg: number; ratingCount: number; lastSeenAt: string | null; isOnline: boolean };
  listing: {
    id: string;
    reference: string;
    title: string;
    status: ListingStatus;
    type?: ListingType;
    rootCategorySlug?: string;
    price: Money | null;
    thumbUrl: string | null;
  } | null;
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

export interface Order {
  id: string;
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
  sourceType: 'order' | 'delivery';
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
