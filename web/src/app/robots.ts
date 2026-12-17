import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/public-api';

/**
 * [17/12/2026] v2 — L'accueil public (« / » : le « $ » veut dire « exactement cette adresse »), les annonces, les catégories, les villes et les
 * pages légales sont ouverts aux moteurs de recherche ; l'administration (tout le reste) ne l'est pas.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: ['/$', '/a/', '/c/', '/v/', '/terms', '/privacy'], disallow: ['/'] }],
    sitemap: SITE_URL ? `${SITE_URL}/sitemap.xml` : undefined,
  };
}
