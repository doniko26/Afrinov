import type { NextConfig } from 'next';

/**
 * L'administration est une application 100 % côté client (SPA) qui parle à l'API Occa’Z Market.
 * Pour un hébergement statique (Nginx, S3, Netlify…), décommentez `output: 'export'`.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // output: 'export',
  images: { unoptimized: true },
  async headers() {
    return [
      // protections du navigateur : pas d'affichage dans un cadre (clic détourné), pas de devinette de type, HTTPS imposé
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        ],
      },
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
