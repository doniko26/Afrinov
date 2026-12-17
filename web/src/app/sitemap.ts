import type { MetadataRoute } from 'next';
import { publicApi, SITE_URL } from '@/lib/public-api';

export const revalidate = 3600;

interface CatNode {
  slug: string;
  children?: CatNode[];
}
const flat = (nodes: CatNode[]): string[] => nodes.flatMap((n) => [n.slug, ...flat(n.children ?? [])]);

/** Plan du site : annonces en ligne, catégories et villes — pour que Google indexe les annonces. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!SITE_URL) return [];
  const [listings, cats, countries] = await Promise.all([
    publicApi<{ ref: string; updatedAt: string }[]>('/listings/sitemap/all', 'fr', 3600),
    publicApi<CatNode[]>('/categories?counts=false', 'fr', 3600),
    publicApi<{ code: string }[]>('/geo/countries', 'fr', 3600),
  ]);
  const cityPages: MetadataRoute.Sitemap = [];
  for (const c of countries ?? []) {
    const cities = await publicApi<{ slug: string }[]>(`/geo/countries/${c.code}/cities`, 'fr', 3600);
    for (const city of cities ?? []) cityPages.push({ url: `${SITE_URL}/v/${c.code.toLowerCase()}/${city.slug}`, changeFrequency: 'daily', priority: 0.6 });
  }
  return [
    { url: `${SITE_URL}/`, changeFrequency: 'daily' as const, priority: 1 },
    ...(cats ? flat(cats) : []).map((slug) => ({ url: `${SITE_URL}/c/${slug}`, changeFrequency: 'daily' as const, priority: 0.7 })),
    ...cityPages,
    ...(listings ?? []).map((l) => ({ url: `${SITE_URL}/a/${l.ref}`, lastModified: new Date(l.updatedAt), changeFrequency: 'weekly' as const, priority: 0.8 })),
  ];
}
