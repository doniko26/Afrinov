import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/public-api';

/**
 * [22/12/2026] v8 — « /delete-account » (instructions de suppression des données, exigées par Meta pour WhatsApp) est ouvert.
 * [22/12/2026] v7 — « /.well-known/ » (liens d'application Android) est ouvert.
 * [21/12/2026] v6 — « /installer » (page « Installer l'application ») est ouvert.
 * [19/12/2026] v5 — « /icon.png », « /apple-icon.png » et « /brand/ » (icône du site et image de partage) sont ouverts : Google doit pouvoir les télécharger.
 * [18/12/2026] v4 — « /boutique/ » (boutiques professionnelles publiques) est ouvert.
 * [17/12/2026] v3 — « /sitemap.xml » et « /_next/ » (scripts et styles nécessaires au rendu des pages) sont ouverts : sans cela Google ne peut
 * pas lire le plan du site ni afficher correctement les pages.
 * v2 — L'accueil public (« / » : le « $ » veut dire « exactement cette adresse »), les annonces, les catégories, les villes et les
 * pages légales sont ouverts aux moteurs de recherche ; l'administration (tout le reste) ne l'est pas.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: ['/$', '/.well-known/', '/a/', '/c/', '/v/', '/boutique/', '/installer', '/terms', '/privacy', '/delete-account', '/sitemap.xml', '/_next/', '/icon.svg', '/icon.png', '/apple-icon.png', '/icons/', '/brand/', '/favicon.ico'], disallow: ['/'] }],
    sitemap: SITE_URL ? `${SITE_URL}/sitemap.xml` : undefined,
  };
}
