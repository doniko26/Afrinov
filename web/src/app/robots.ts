import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/public-api';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: ['/a/', '/c/', '/v/'], disallow: ['/'] }],
    sitemap: SITE_URL ? `${SITE_URL}/sitemap.xml` : undefined,
  };
}
