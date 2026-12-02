import type { NextConfig } from 'next';

/**
 * L'administration est une application 100 % côté client (SPA) qui parle à l'API AFRINOV.
 * Pour un hébergement statique (Nginx, S3, Netlify…), décommentez `output: 'export'`.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // output: 'export',
  images: { unoptimized: true },
};

export default nextConfig;
