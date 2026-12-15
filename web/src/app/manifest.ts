import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Occa’Z Market — Administration',
    short_name: 'Occa’Z Market Admin',
    description: 'Espace d’administration de la plateforme Occa’Z Market',
    lang: 'fr',
    start_url: '/dashboard',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#F7F8FA',
    theme_color: '#17306B',
    categories: ['business', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Annonces', url: '/listings', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Signalements', url: '/reports', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Pièces d’identité', url: '/identity', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
