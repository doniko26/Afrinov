import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/public-api';

/**
 * [18/12/2026] v4 — « /boutique/ » (boutiques professionnelles publiques) est ouvert.
 * [17/12/2026] v3 — « /sitemap.xml » et « /_next/ » (scripts et styles nécessaires au rendu des pages) sont ouverts : sans cela Google ne peut
 * pas lire le plan du site ni afficher correctement les pages.
 * v2 — L'accueil public (« / » : le « $ » veut dire « exactement cette adresse »), les annonces, les catégories, les villes et les
 * pages légales sont ouverts aux moteurs de recherche ; l'administration (tout le reste) ne l'est pas.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: ['/$', '/a/', '/c/', '/v/', '/boutique/', '/terms', '/privacy', '/sitemap.xml', '/_next/', '/icon.svg', '/icons/', '/favicon.ico'], disallow: ['/'] }],
    sitemap: SITE_URL ? `${SITE_URL}/sitemap.xml` : undefined,
  };
}
