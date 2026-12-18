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
  seller: { displayName: string; avatarUrl?: string | null; accountType?: string; identityStatus?: string };
  deliveryAvailable: boolean;
  badges: { featured: boolean; urgent: boolean };
  publishedAt: string | null;
  updatedAt: string;
}

const T = {
  fr: { openApp: "Ouvrir dans l'application", download: 'Contacter le vendeur dans Occa’Z Market', negotiable: 'Prix négociable', delivery: 'Livraison possible', verified: 'Vendeur vérifié', pro: 'Professionnel', details: 'Caractéristiques', description: 'Description', seller: 'Vendeur', sold: 'Cette annonce est vendue', similar: 'Autres annonces', empty: 'Aucune annonce pour le moment.', notFound: 'Annonce introuvable', notFoundText: "Cette annonce n'existe plus ou a été retirée.", tagline: "La marketplace d'Afrique de l'Ouest", protect: 'Achat protégé disponible dans l’application', allIn: 'Annonces', in: 'à', safety: 'Pour votre sécurité : ne payez jamais à l’avance hors de l’application.', page: 'Page', wanted: 'Recherche', budget: 'Budget', budgetOpen: 'Budget à discuter', haveIt: 'J’ai ce qu’il faut : répondre dans Occa’Z Market' },
  en: { openApp: 'Open in the app', download: 'Contact the seller in Occa’Z Market', negotiable: 'Negotiable price', delivery: 'Delivery available', verified: 'Verified seller', pro: 'Professional', details: 'Details', description: 'Description', seller: 'Seller', sold: 'This listing is sold', similar: 'More listings', empty: 'No listings yet.', notFound: 'Listing not found', notFoundText: 'This listing no longer exists or was removed.', tagline: 'The West African marketplace', protect: 'Protected purchase available in the app', allIn: 'Listings', in: 'in', safety: 'For your safety: never pay in advance outside the app.', page: 'Page', wanted: 'Wanted', budget: 'Budget', budgetOpen: 'Budget open', haveIt: 'I have it: reply in Occa’Z Market' },
  pt: { openApp: 'Abrir na aplicação', download: 'Contactar o vendedor no Occa’Z Market', negotiable: 'Preço negociável', delivery: 'Entrega disponível', verified: 'Vendedor verificado', pro: 'Profissional', details: 'Características', description: 'Descrição', seller: 'Vendedor', sold: 'Este anúncio está vendido', similar: 'Mais anúncios', empty: 'Ainda sem anúncios.', notFound: 'Anúncio não encontrado', notFoundText: 'Este anúncio já não existe ou foi removido.', tagline: 'O marketplace da África Ocidental', protect: 'Compra protegida disponível na aplicação', allIn: 'Anúncios', in: 'em', safety: 'Para sua segurança: nunca pague adiantado fora da aplicação.', page: 'Página', wanted: 'Procura', budget: 'Orçamento', budgetOpen: 'Orçamento a combinar', haveIt: 'Tenho: responder no Occa’Z Market' },
} as const;

export type PublicKey = keyof (typeof T)['fr'];
export const pt = (lang: Lang, key: PublicKey): string => T[lang][key];

/** « 1 annonce » / « 12 annonces » (et équivalents EN/PT) : bon accord au singulier. */
export function countLabel(lang: Lang, n: number): string {
  const one = n === 1;
  if (lang === 'en') return `${n} ${one ? 'listing' : 'listings'}`;
  if (lang === 'pt') return `${n} ${one ? 'anúncio' : 'anúncios'}`;
  return `${n} ${one ? 'annonce' : 'annonces'}`;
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

/** Lien « ouvrir dans l'application » (pont https → ardo://). */
export const openInApp = (path: string): string => `${API_URL}/open?to=${encodeURIComponent(path)}`;
