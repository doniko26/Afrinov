import { api, filePart } from './client';
import type {
  AppNotification, ChatMessage, City, Conversation, Country, CourierProfile, CategoryNode, Currency, Delivery,
  DeliveryMode, ListingCard, ListingDetail, ListingStatus, ListingType, Me, Order, OrderStatus, Paginated,
  PaymentMethod, PaymentStatus, PendingReview, PromotionPlan, PublicProfile, ReportReason, ReportTarget, Review,
  ReviewContext, SavedSearch, Talent, Tokens, VehicleType, ItemCondition, PriceUnit,
} from './types';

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

type AuthResult = { user: Me; tokens: Tokens };

export const Auth = {
  checkEmail: (email: string) => api<{ exists: boolean; methods: string[] }>('/auth/check-email', { body: { email }, auth: false }),
  login: (email: string, password: string) => api<AuthResult>('/auth/login', { body: { email, password }, auth: false }),
  register: (body: { email: string; password: string; displayName: string; accountType: 'PERSONAL' | 'PROFESSIONAL'; countryCode?: string; phone?: string; locale: string; acceptTerms: true }) =>
    api<AuthResult>('/auth/register', { body, auth: false }),
  google: (idToken: string, locale: string, countryCode?: string) => api<AuthResult>('/auth/google', { body: { idToken, locale, countryCode }, auth: false }),
  logout: (refreshToken?: string) => api<{ success: boolean }>('/auth/logout', { body: { refreshToken } }),
  verifyEmail: (code: string) => api<{ verified: boolean }>('/auth/email/verify', { body: { code } }),
  resendEmail: () => api<{ sent?: boolean }>('/auth/email/resend', { body: {} }),
  forgot: (email: string) => api<{ sent: boolean }>('/auth/password/forgot', { body: { email }, auth: false }),
  reset: (email: string, code: string, password: string) => api<{ success: boolean }>('/auth/password/reset', { body: { email, code, password }, auth: false }),
  sendPhoneCode: (phone: string) => api<{ sent: boolean; phone: string }>('/auth/phone/send-code', { body: { phone } }),
  verifyPhone: (phone: string, code: string) => api<{ verified: boolean }>('/auth/phone/verify', { body: { phone, code } }),
};

export const MeApi = {
  get: () => api<Me>('/me'),
  deleteAccount: () => api<unknown>('/me', { method: 'DELETE' }),
  update: (body: Partial<Pick<Me, 'displayName' | 'firstName' | 'lastName' | 'bio' | 'locale' | 'preferredCurrencyCode' | 'countryCode' | 'cityId' | 'showPhone' | 'whatsappNumber' | 'addressLine' | 'neighborhood' | 'postalCode'>>) =>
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
  cities: (countryCode: string, q?: string) => api<City[]>(`/geo/countries/${countryCode}/cities`, { query: { q }, auth: false }),
  currencies: () => api<Currency[]>('/currencies', { auth: false }),
  settings: () => api<Record<string, unknown>>('/settings/public', { auth: false }),
};

export const Listings = {
  search: (params: SearchParams) => api<Paginated<ListingCard>>('/listings', { query: params as Record<string, string | number | boolean | string[] | undefined> }),
  featured: (countryCode?: string) => api<ListingCard[]>('/listings/featured', { query: { countryCode } }),
  detail: (id: string) => api<ListingDetail>(`/listings/${id}`),
  similar: (id: string) => api<ListingCard[]>(`/listings/${id}/similar`),
  create: (body: ListingInput) => api<{ id: string; reference: string; status: ListingStatus }>('/listings', { body }),
  update: (id: string, body: Partial<ListingInput>) => api<ListingDetail>(`/listings/${id}`, { method: 'PATCH', body }),
  uploadImages: (id: string, files: PickedFile[], roomLabels: (string | null)[]) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', filePart(f)));
    form.append('roomLabels', JSON.stringify(roomLabels));
    return api<unknown[]>(`/listings/${id}/images`, { form });
  },
  removeImage: (id: string, imageId: string) => api(`/listings/${id}/images/${imageId}`, { method: 'DELETE' }),
  publish: (id: string) => api<{ id: string; reference: string; status: ListingStatus }>(`/listings/${id}/publish`, { body: {} }),
  sold: (id: string) => api(`/listings/${id}/sold`, { body: {} }),
  renew: (id: string) => api(`/listings/${id}/renew`, { body: {} }),
  archive: (id: string) => api(`/listings/${id}/archive`, { body: {} }),
  remove: (id: string) => api(`/listings/${id}`, { method: 'DELETE' }),
  revealPhone: (id: string) => api<{ phone: string; whatsapp: string | null; whatsappUrl: string | null }>(`/listings/${id}/reveal-phone`, { body: {} }),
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
  }) => api<Order>('/orders', { body }),
  list: (role?: 'buyer' | 'seller', status?: OrderStatus, page = 1) => api<Paginated<Order>>('/orders', { query: { role, status, page, limit: 30 } }),
  one: (id: string) => api<Order>(`/orders/${id}`),
  accept: (id: string, deliveryFee?: number) => api<Order>(`/orders/${id}/accept`, { body: { deliveryFee } }),
  reject: (id: string, reason?: string) => api<Order>(`/orders/${id}/reject`, { body: { reason } }),
  cancel: (id: string, reason?: string) => api<Order>(`/orders/${id}/cancel`, { body: { reason } }),
  ship: (id: string) => api<Order>(`/orders/${id}/ship`, { body: {} }),
  delivered: (id: string) => api<Order>(`/orders/${id}/delivered`, { body: {} }),
  confirm: (id: string) => api<Order>(`/orders/${id}/confirm`, { body: {} }),
  dispute: (id: string, reason?: string) => api<Order>(`/orders/${id}/dispute`, { body: { reason } }),
  payment: (id: string, paymentStatus: PaymentStatus, paymentReference?: string) =>
    api<Order>(`/orders/${id}/payment`, { method: 'PATCH', body: { paymentStatus, paymentReference } }),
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
  create: (body: { targetUserId: string; context: ReviewContext; rating: number; comment?: string; orderId?: string; deliveryId?: string; listingId?: string }) =>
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
  request: (listingId: string, planId: string, paymentMethod: PaymentMethod, paymentReference?: string) =>
    api(`/listings/${listingId}/promotions`, { body: { planId, paymentMethod, paymentReference } }),
};
