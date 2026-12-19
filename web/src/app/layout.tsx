import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'Occa’Z Market — Administration',
  description: 'Espace d’administration de la plateforme Occa’Z Market',
  robots: { index: false, follow: false },
  applicationName: 'Occa’Z Market Admin',
  appleWebApp: { capable: true, title: 'Occa’Z Market Admin', statusBarStyle: 'default' },
  // Icônes : celles du dossier app (favicon.ico, icon.png 512 px, icon.svg, apple-icon.png) sont déclarées automatiquement dans <head>, comme
  // pour Occa’Z GO. Google préfère un PNG carré dont le côté est un multiple de 48 px et une adresse stable, lisible sans connexion.
  openGraph: {
    siteName: 'Occa’Z Market',
    images: [{ url: '/brand/og-market.png', width: 1200, height: 630, alt: 'Occa’Z Market' }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#17306B',
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-dvh font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
