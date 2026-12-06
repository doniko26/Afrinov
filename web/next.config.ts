import type { NextConfig } from 'next';

/**
 * L'administration est une application 100 % côté client (SPA) qui parle à l'API Ardoland.
 * Pour un hébergement statique (Nginx, S3, Netlify…), décommentez `output: 'export'`.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // output: 'export',
  images: { unoptimized: true },
  async headers() {
    return [
      // le service worker ne doit jamais être mis en cache par le navigateur, sinon les mises à jour n'arrivent pas
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;
