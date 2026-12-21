import type { MetadataRoute } from 'next';
import { publicApi, SITE_URL, type PublicCombo } from '@/lib/public-api';

export const revalidate = 3600;

interface CatNode {
  slug: string;
  children?: CatNode[];
}
const flat = (nodes: CatNode[]): string[] => nodes.flatMap((n) => [n.slug, ...flat(n.children ?? [])]);

/** Plan du site : annonces en ligne, catégories et villes — pour que Google indexe les annonces. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!SITE_URL) return [];
  const [listings, cats, countries, combos, shops] = await Promise.all([
    publicApi<{ ref: string; updatedAt: string }[]>('/listings/sitemap/all', 'fr', 3600),
    publicApi<CatNode[]>('/categories?counts=false', 'fr', 3600),
    publicApi<{ code: string }[]>('/geo/countries', 'fr', 3600),
    publicApi<PublicCombo[]>('/listings/sitemap/combos', 'fr', 3600),
    publicApi<{ slug: string; updatedAt: string }[]>('/shops/sitemap/all', 'fr', 3600),
  ]);
  // Villes de tous les pays en parallèle (et non l'une après l'autre) : plan du site rapide, même si l'API vient de se réveiller.
  const cityLists = await Promise.all(
    (countries ?? []).map(async (c) => ({
      code: c.code.toLowerCase(),
      cities: (await publicApi<{ slug: string }[]>(`/geo/countries/${c.code}/cities`, 'fr', 3600)) ?? [],
    })),
  );
  const cityPages: MetadataRoute.Sitemap = cityLists.flatMap(({ code, cities }) =>
    cities.map((city) => ({ url: `${SITE_URL}/v/${code}/${city.slug}`, changeFrequency: 'daily' as const, priority: 0.6 })),
  );
  return [
    { url: `${SITE_URL}/`, changeFrequency: 'daily' as const, priority: 1 },
    { url: `${SITE_URL}/installer`, changeFrequency: 'monthly' as const, priority: 0.5 },
    ...(cats ? flat(cats) : []).map((slug) => ({ url: `${SITE_URL}/c/${slug}`, changeFrequency: 'daily' as const, priority: 0.7 })),
    ...cityPages,
    // pages « catégorie dans une ville » : uniquement celles qui ont des annonces
    ...(combos ?? []).map((c) => ({ url: `${SITE_URL}/v/${c.cc}/${c.city}/${c.category}`, changeFrequency: 'daily' as const, priority: 0.65 })),
    ...(shops ?? []).map((sh) => ({ url: `${SITE_URL}/boutique/${sh.slug}`, lastModified: new Date(sh.updatedAt), changeFrequency: 'weekly' as const, priority: 0.6 })),
    ...(listings ?? []).map((l) => ({ url: `${SITE_URL}/a/${l.ref}`, lastModified: new Date(l.updatedAt), changeFrequency: 'weekly' as const, priority: 0.8 })),
  ];
}
