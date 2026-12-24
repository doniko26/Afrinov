import { API_URL } from './api';
import type { Lang } from './types';

/** Lecture publique de l'API côté serveur (pages partageables et référencement) — aucune authentification. */
function normalizeSiteUrl(raw: string | undefined): string {
  let v = (raw ?? '').trim();
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`; // tolère "market.occaz.sarl" sans protocole
  try {
    return new URL(v).origin;
  } catch {
    return '';
  }
}
export const SITE_URL = normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

export function pickLang(raw: string | string[] | undefined): Lang {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v === 'en' || v === 'pt' ? v : 'fr';
}

export async function publicApi<T>(path: string, lang: Lang = 'fr', revalidate = 300): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}${path}`, { headers: { 'x-lang': lang, Accept: 'application/json' }, next: { revalidate } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export interface PublicMoney {
  amount: number;
  currency: string;
}
export interface PublicCard {
  id: string;
  reference: string;
  type: string;
  title: string;
  price: PublicMoney | null;
  priceUnit?: string | null;
  cover: { url: string; thumbUrl: string } | null;
  category: { slug: string; name: string };
  city: { id: string; name: string } | null;
  badges: { featured: boolean; urgent: boolean; pro: boolean; verifiedSeller: boolean };
}
export interface PublicPage<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}
export interface PublicDetail {
  id: string;
  /** « réservé » = commande en cours, pas encore terminée */
  availability?: 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'UNAVAILABLE';
  reference: string;
  type: string;
  status: string;
  title: string;
  description: string;
  price: PublicMoney | null;
  priceUnit?: string | null;
  isNegotiable: boolean;
  images: { id: string; url: string; thumbUrl: string; width?: number; height?: number }[];
  category: { id: string; slug: string; name: string };
  breadcrumb: { id: string; slug: string; name: string }[];
  attributes: { key: string; label: string; display: string }[];
  location: { country: { code: string; name: string; flag?: string }; city: { id: string; name: string }; neighborhood?: string | null };
  /** délai de réponse habituel du vendeur (heures) */
  sellerReplyHours?: number | null;
  seller: { displayName: string; avatarUrl?: string | null; accountType?: string; identityStatus?: string; badges?: { identityVerified?: boolean }; trust?: { score: number; level: 'NEW' | 'GROWING' | 'TRUSTED' | 'EXCELLENT' }; shop?: { name: string; slug: string; logoUrl?: string | null; isVerified?: boolean } | null };
  deliveryAvailable: boolean;
  badges: { featured: boolean; urgent: boolean };
  publishedAt: string | null;
  updatedAt: string;
}

const T = {
  fr: { replyFast: 'Répond généralement en moins d’une heure', replyHours: 'Répond généralement en {n} h', replyDay: 'Répond généralement en un à deux jours', replyDays: 'Répond généralement après plusieurs jours', reserved: 'Article réservé', rented: 'Ce bien est loué', goneText: 'Cet article n’est plus à vendre.', reservedText: 'Une vente est en cours avec un acheteur.', seeSimilar: 'Voir les annonces similaires', openApp: "Ouvrir dans l'application", download: 'Contacter le vendeur dans Occa’Z Market', negotiable: 'Prix négociable', delivery: 'Livraison possible', verified: 'Vendeur vérifié', pro: 'Professionnel', details: 'Caractéristiques', description: 'Description', seller: 'Vendeur', privateSeller: 'Vendeur particulier', zoom: 'Agrandir la photo', close: 'Fermer', prev: 'Photo précédente', next: 'Photo suivante', sold: 'Cette annonce est vendue', similar: 'Autres annonces', empty: 'Aucune annonce pour le moment.', notFound: 'Annonce introuvable', notFoundText: "Cette annonce n'existe plus ou a été retirée.", tagline: "La marketplace d'Afrique de l'Ouest", protect: 'Achat protégé disponible dans l’application', allIn: 'Annonces', in: 'à', safety: 'Pour votre sécurité : ne payez jamais à l’avance hors de l’application.', page: 'Page', wanted: 'Recherche', budget: 'Budget', budgetOpen: 'Budget à discuter', haveIt: 'J’ai ce qu’il faut : répondre dans Occa’Z Market', share: 'Partager', shareWhatsApp: 'Partager sur WhatsApp', copyLink: 'Copier le lien', linkCopied: 'Lien copié ✔', shareMore: 'Autres options', shop: 'Boutique', viewShop: 'Voir la boutique', shopListings: 'Annonces de la boutique', shopNotFound: 'Boutique introuvable', shopNotFoundText: 'Cette boutique n’existe plus ou n’est pas disponible.', shopVerified: 'Boutique vérifiée', memberSince: 'Membre depuis', otherCategories: 'Autres catégories dans cette ville', otherCities: 'Cette catégorie dans d’autres villes', allCategories: 'Toutes les annonces', backTo: 'Retour', rentTitle: 'Louer ce véhicule', rentFrom: 'À partir de', perDay: 'jour', perWeek: 'semaine', perMonth: 'mois', perHour: 'heure', perYear: 'an', rentDay: 'Par jour', rentWeek: 'Par semaine', rentMonth: 'Par mois', deposit: 'Caution', minDuration: 'Durée minimale', maxDuration: 'Durée maximale', nDays: 'jours', mileage: 'Kilométrage', mileageUnlimited: 'Illimité', mileageLimit: 'km / jour inclus', withDriver: 'Avec chauffeur', instantBooking: 'Réservation immédiate', pickDates: 'Choisissez vos dates', dateStart: 'Remise du véhicule', dateEnd: 'Restitution', quoteTotal: 'Total de la location', quoteChecking: 'Calcul en cours…', quoteFree: '✔ Disponible à ces dates', quoteTaken: '✖ Déjà réservé sur cette période', quoteSaving: 'Vous économisez', quoteError: 'Calcul impossible pour ces dates.', bookInApp: 'Réserver dans l’application', unitMonth: 'mois', unitMonths: 'mois', unitWeek: 'semaine', unitWeeks: 'semaines', unitDay: 'jour', unitDays: 'jours', busyTitle: 'Dates déjà réservées', busyNone: 'Aucune période réservée pour le moment.', pickupNote: 'Remise du véhicule', rentHint: 'Le prix le plus avantageux est calculé automatiquement (jours, semaines, mois).', trustTrusted: 'Vendeur de confiance', trustExcellent: 'Vendeur très fiable', sellerVerifiedNote: 'Vendeur vérifié : sa pièce d’identité a été contrôlée par Occa’Z Market.', sellerUnverifiedNote: 'Vendeur non vérifié : sa pièce d’identité n’a pas encore été contrôlée. Restez prudent : voyez l’article en personne et ne payez jamais à l’avance.' },
  en: { replyFast: 'Usually replies within an hour', replyHours: 'Usually replies within {n} h', replyDay: 'Usually replies in one to two days', replyDays: 'Usually takes several days to reply', reserved: 'Item reserved', rented: 'This property is rented', goneText: 'This item is no longer for sale.', reservedText: 'A sale is in progress with a buyer.', seeSimilar: 'See similar listings', openApp: 'Open in the app', download: 'Contact the seller in Occa’Z Market', negotiable: 'Negotiable price', delivery: 'Delivery available', verified: 'Verified seller', pro: 'Professional', details: 'Details', description: 'Description', seller: 'Seller', privateSeller: 'Private seller', zoom: 'Enlarge photo', close: 'Close', prev: 'Previous photo', next: 'Next photo', sold: 'This listing is sold', similar: 'More listings', empty: 'No listings yet.', notFound: 'Listing not found', notFoundText: 'This listing no longer exists or was removed.', tagline: 'The West African marketplace', protect: 'Protected purchase available in the app', allIn: 'Listings', in: 'in', safety: 'For your safety: never pay in advance outside the app.', page: 'Page', wanted: 'Wanted', budget: 'Budget', budgetOpen: 'Budget open', haveIt: 'I have it: reply in Occa’Z Market', share: 'Share', shareWhatsApp: 'Share on WhatsApp', copyLink: 'Copy link', linkCopied: 'Link copied ✔', shareMore: 'More options', shop: 'Shop', viewShop: 'View the shop', shopListings: 'Shop listings', shopNotFound: 'Shop not found', shopNotFoundText: 'This shop no longer exists or is unavailable.', shopVerified: 'Verified shop', memberSince: 'Member since', otherCategories: 'More categories in this city', otherCities: 'This category in other cities', allCategories: 'All listings', backTo: 'Back', rentTitle: 'Rent this vehicle', rentFrom: 'From', perDay: 'day', perWeek: 'week', perMonth: 'month', perHour: 'hour', perYear: 'year', rentDay: 'Per day', rentWeek: 'Per week', rentMonth: 'Per month', deposit: 'Deposit', minDuration: 'Minimum duration', maxDuration: 'Maximum duration', nDays: 'days', mileage: 'Mileage', mileageUnlimited: 'Unlimited', mileageLimit: 'km / day included', withDriver: 'With driver', instantBooking: 'Instant booking', pickDates: 'Choose your dates', dateStart: 'Pick-up', dateEnd: 'Return', quoteTotal: 'Rental total', quoteChecking: 'Calculating…', quoteFree: '✔ Available on these dates', quoteTaken: '✖ Already booked during this period', quoteSaving: 'You save', quoteError: 'Cannot calculate for these dates.', bookInApp: 'Book in the app', unitMonth: 'month', unitMonths: 'months', unitWeek: 'week', unitWeeks: 'weeks', unitDay: 'day', unitDays: 'days', busyTitle: 'Already booked', busyNone: 'No booked period at the moment.', pickupNote: 'Pick-up', rentHint: 'The best price is calculated automatically (days, weeks, months).', trustTrusted: 'Trusted seller', trustExcellent: 'Highly trusted seller', sellerVerifiedNote: 'Verified seller: their ID has been checked by Occa’Z Market.', sellerUnverifiedNote: 'Unverified seller: their ID has not been checked yet. Stay careful: see the item in person and never pay in advance.' },
  pt: { replyFast: 'Responde normalmente em menos de uma hora', replyHours: 'Responde normalmente em {n} h', replyDay: 'Responde normalmente num a dois dias', replyDays: 'Costuma demorar vários dias a responder', reserved: 'Artigo reservado', rented: 'Este imóvel está arrendado', goneText: 'Este artigo já não está à venda.', reservedText: 'Há uma venda em curso com um comprador.', seeSimilar: 'Ver anúncios parecidos', openApp: 'Abrir na aplicação', download: 'Contactar o vendedor no Occa’Z Market', negotiable: 'Preço negociável', delivery: 'Entrega disponível', verified: 'Vendedor verificado', pro: 'Profissional', details: 'Características', description: 'Descrição', seller: 'Vendedor', privateSeller: 'Vendedor particular', zoom: 'Ampliar foto', close: 'Fechar', prev: 'Foto anterior', next: 'Foto seguinte', sold: 'Este anúncio está vendido', similar: 'Mais anúncios', empty: 'Ainda sem anúncios.', notFound: 'Anúncio não encontrado', notFoundText: 'Este anúncio já não existe ou foi removido.', tagline: 'O marketplace da África Ocidental', protect: 'Compra protegida disponível na aplicação', allIn: 'Anúncios', in: 'em', safety: 'Para sua segurança: nunca pague adiantado fora da aplicação.', page: 'Página', wanted: 'Procura', budget: 'Orçamento', budgetOpen: 'Orçamento a combinar', haveIt: 'Tenho: responder no Occa’Z Market', share: 'Partilhar', shareWhatsApp: 'Partilhar no WhatsApp', copyLink: 'Copiar ligação', linkCopied: 'Ligação copiada ✔', shareMore: 'Mais opções', shop: 'Loja', viewShop: 'Ver a loja', shopListings: 'Anúncios da loja', shopNotFound: 'Loja não encontrada', shopNotFoundText: 'Esta loja já não existe ou não está disponível.', shopVerified: 'Loja verificada', memberSince: 'Membro desde', otherCategories: 'Mais categorias nesta cidade', otherCities: 'Esta categoria noutras cidades', allCategories: 'Todos os anúncios', backTo: 'Voltar', rentTitle: 'Alugar este veículo', rentFrom: 'A partir de', perDay: 'dia', perWeek: 'semana', perMonth: 'mês', perHour: 'hora', perYear: 'ano', rentDay: 'Por dia', rentWeek: 'Por semana', rentMonth: 'Por mês', deposit: 'Caução', minDuration: 'Duração mínima', maxDuration: 'Duração máxima', nDays: 'dias', mileage: 'Quilometragem', mileageUnlimited: 'Ilimitada', mileageLimit: 'km / dia incluídos', withDriver: 'Com motorista', instantBooking: 'Reserva imediata', pickDates: 'Escolha as datas', dateStart: 'Entrega', dateEnd: 'Devolução', quoteTotal: 'Total do aluguer', quoteChecking: 'A calcular…', quoteFree: '✔ Disponível nestas datas', quoteTaken: '✖ Já reservado neste período', quoteSaving: 'Poupa', quoteError: 'Não foi possível calcular para estas datas.', bookInApp: 'Reservar na aplicação', unitMonth: 'mês', unitMonths: 'meses', unitWeek: 'semana', unitWeeks: 'semanas', unitDay: 'dia', unitDays: 'dias', busyTitle: 'Datas já reservadas', busyNone: 'Nenhum período reservado de momento.', pickupNote: 'Entrega do veículo', rentHint: 'O melhor preço é calculado automaticamente (dias, semanas, meses).', trustTrusted: 'Vendedor de confiança', trustExcellent: 'Vendedor muito fiável', sellerVerifiedNote: 'Vendedor verificado: o documento foi controlado pelo Occa’Z Market.', sellerUnverifiedNote: 'Vendedor não verificado: o documento ainda não foi controlado. Tenha cuidado: veja o artigo pessoalmente e nunca pague antecipadamente.' },
} as const;

export type PublicKey = keyof (typeof T)['fr'];
export const pt = (lang: Lang, key: PublicKey): string => T[lang][key];

/** Phrase « Répond généralement… » à partir du délai habituel du vendeur. */
export function replyText(lang: Lang, hours: number): string {
  const key = hours <= 1 ? 'replyFast' : hours < 24 ? 'replyHours' : hours <= 48 ? 'replyDay' : 'replyDays';
  return pt(lang, key).replace('{n}', String(hours));
}

/** « 1 annonce » / « 12 annonces » (et équivalents EN/PT) : bon accord au singulier. */
export function countLabel(lang: Lang, n: number): string {
  const one = n === 1;
  if (lang === 'en') return `${n} ${one ? 'listing' : 'listings'}`;
  if (lang === 'pt') return `${n} ${one ? 'anúncio' : 'anúncios'}`;
  return `${n} ${n < 2 ? 'annonce' : 'annonces'}`; // en français, 0 et 1 s'accordent au singulier
}

/** Titre, description et phrase d'introduction d'une page catégorie : texte utile pour les moteurs de recherche et les visiteurs. */
export function categoryCopy(lang: Lang, name: string, total: number): { title: string; description: string; intro: string } {
  const n = countLabel(lang, total);
  if (lang === 'en')
    return {
      title: `${name}: listings in Guinea and West Africa | Occa’Z Market`,
      description: `Browse ${name.toLowerCase()} listings in Guinea and West Africa on Occa’Z Market: ${n} online, no account needed.`,
      intro: `Browse ${name.toLowerCase()} listings in Guinea and West Africa, no account needed.`,
    };
  if (lang === 'pt')
    return {
      title: `${name}: anúncios na Guiné e na África Ocidental | Occa’Z Market`,
      description: `Consulte os anúncios de ${name.toLowerCase()} na Guiné e na África Ocidental no Occa’Z Market: ${n} online, sem conta.`,
      intro: `Consulte os anúncios de ${name.toLowerCase()} na Guiné e na África Ocidental, sem criar conta.`,
    };
  return {
    title: `${name} : annonces en Guinée et Afrique de l’Ouest | Occa’Z Market`,
    description: `Consultez les annonces ${name.toLowerCase()} en Guinée et en Afrique de l’Ouest sur Occa’Z Market : ${n} en ligne, sans créer de compte.`,
    intro: `Consultez les annonces ${name.toLowerCase()} en Guinée et en Afrique de l’Ouest, sans créer de compte.`,
  };
}

/** Titre, description et introduction d'une page ville. */
export function cityCopy(lang: Lang, city: string, total: number): { title: string; description: string; intro: string } {
  const n = countLabel(lang, total);
  if (lang === 'en')
    return {
      title: `Listings in ${city}: property, vehicles, jobs | Occa’Z Market`,
      description: `${n} in ${city}: property, vehicles, jobs, electronics and services on Occa’Z Market, no account needed.`,
      intro: `Property, vehicles, jobs and services in ${city}, no account needed.`,
    };
  if (lang === 'pt')
    return {
      title: `Anúncios em ${city}: imóveis, veículos, empregos | Occa’Z Market`,
      description: `${n} em ${city}: imóveis, veículos, empregos, eletrónica e serviços no Occa’Z Market, sem conta.`,
      intro: `Imóveis, veículos, empregos e serviços em ${city}, sem criar conta.`,
    };
  return {
    title: `Annonces à ${city} : immobilier, véhicules, emplois | Occa’Z Market`,
    description: `${n} à ${city} : immobilier, véhicules, emplois, électronique et services sur Occa’Z Market, sans créer de compte.`,
    intro: `Immobilier, véhicules, emplois et services à ${city}, sans créer de compte.`,
  };
}

/** Titre, description et introduction d'une page « catégorie dans une ville » (ex. Locations à Conakry). */
export function cityCategoryCopy(lang: Lang, category: string, city: string, total: number): { title: string; description: string; intro: string } {
  const n = countLabel(lang, total);
  const cat = category.toLowerCase();
  if (lang === 'en')
    return {
      title: `${category} in ${city}: ${n} | Occa’Z Market`,
      description: `${category} in ${city}: ${n} on Occa’Z Market, the West African marketplace. Browse photos and prices, no account needed.`,
      intro: `Browse ${cat} listings in ${city}: photos, prices and sellers, no account needed.`,
    };
  if (lang === 'pt')
    return {
      title: `${category} em ${city}: ${n} | Occa’Z Market`,
      description: `${category} em ${city}: ${n} no Occa’Z Market, o marketplace da África Ocidental. Veja fotos e preços, sem conta.`,
      intro: `Consulte os anúncios de ${cat} em ${city}: fotos, preços e vendedores, sem criar conta.`,
    };
  return {
    title: `${category} à ${city} : ${n} | Occa’Z Market`,
    description: `${category} à ${city} : ${n} sur Occa’Z Market, la marketplace d’Afrique de l’Ouest. Photos et prix à consulter, sans créer de compte.`,
    intro: `Consultez les annonces ${cat} à ${city} : photos, prix et vendeurs, sans créer de compte.`,
  };
}

/** Boutique professionnelle publique. */
export interface PublicShop {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  isVerified: boolean;
  listingsCount: number;
  owner: { city?: { id: string; name: string } | null; countryCode?: string | null; memberSince?: string; rating?: { average: number; count: number } };
}

/** Nœud de l'arbre des catégories (public). */
export interface PublicCatNode {
  slug: string;
  name: string;
  listingCount?: number;
  children?: PublicCatNode[];
}
/** Combinaison pays + ville + catégorie qui a au moins une annonce en ligne. */
export interface PublicCombo {
  cc: string;
  city: string;
  cityName: string;
  category: string;
  count: number;
}
export const flatCats = (nodes: PublicCatNode[]): PublicCatNode[] => nodes.flatMap((n) => [n, ...flatCats(n.children ?? [])]);

/** Offre de location d'un véhicule (API publique `GET listings/:ref/rental`). */
export interface PublicRental {
  offer: {
    currency: string;
    pricePerDay: number;
    pricePerWeek: number | null;
    pricePerMonth: number | null;
    securityDeposit: number | null;
    minDays: number;
    maxDays: number;
    withDriver: boolean;
    mileageLimitKm: number | null;
    pickupNote: string | null;
    instantBooking: boolean;
  } | null;
  busy: { start: string; end: string; kind: 'booked' | 'blocked' }[];
}

/** « / jour », « / mois »… pour les prix à l'unité de temps (location) ; vide pour un prix total. */
export function unitSuffix(lang: Lang, unit?: string | null): string {
  const key = unit === 'PER_DAY' ? 'perDay' : unit === 'PER_WEEK' ? 'perWeek' : unit === 'PER_MONTH' ? 'perMonth' : unit === 'PER_HOUR' ? 'perHour' : unit === 'PER_YEAR' ? 'perYear' : null;
  return key ? ` / ${pt(lang, key)}` : '';
}

/** Lien « ouvrir dans l'application » (pont https → ardo://). */
export const openInApp = (path: string): string => `${API_URL}/open?to=${encodeURIComponent(path)}`;
