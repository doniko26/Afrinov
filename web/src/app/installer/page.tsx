// web/src/app/installer/page.tsx
//
// [21/12/2026] v1 — Page publique « Installer l'application » : https://market.occaz.sarl/installer (français, anglais « ?lang=en », portugais « ?lang=pt »).
// Bouton de téléchargement adapté au téléphone, étapes d'installation, avantages de l'application. Les liens (APK, Google Play, App Store)
// se règlent dans les variables d'environnement du site — voir lib/app-links.ts et LISEZMOI-INSTALLATION-APP.txt.
import type { CSSProperties } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Bell, Camera, ShieldCheck, Truck } from 'lucide-react';
import { RevealRoot } from '@/components/home/reveal';
import { InstallApp } from '@/components/install-app';
import { Logo } from '@/components/logo';
import { PublicShell } from '@/components/public';
import { INSTALL } from '@/content/install';
import { pickLang, SITE_URL } from '@/lib/public-api';

type Props = { searchParams: Promise<{ lang?: string }> };

const delay = (i: number): CSSProperties => ({ ['--d' as string]: `${Math.min(i, 8) * 70}ms` });
const BASE = SITE_URL || 'https://market.occaz.sarl';
const PERK_LOOK = [
  { Icon: Bell, bg: '#E3DBF7', fg: '#6F5BC6' },
  { Icon: ShieldCheck, bg: '#D5EEE4', fg: '#2F9E76' },
  { Icon: Truck, bg: '#FDEFCB', fg: '#D69A1D' },
  { Icon: Camera, bg: '#D3E6F7', fg: '#3A7BC8' },
];

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const lang = pickLang((await searchParams).lang);
  const c = INSTALL[lang];
  return {
    title: c.metaTitle,
    description: c.metaDescription,
    robots: { index: true, follow: true },
    alternates: { canonical: `${BASE}/installer` },
    openGraph: { title: c.metaTitle, description: c.metaDescription, url: `${BASE}/installer`, siteName: 'Occa’Z Market', type: 'website', images: [{ url: '/brand/og-market.png', width: 1200, height: 630 }] },
  };
}

export default async function InstallPage({ searchParams }: Props) {
  const lang = pickLang((await searchParams).lang);
  const c = INSTALL[lang];
  const lq = lang === 'fr' ? '' : `?lang=${lang}`;

  return (
    <PublicShell lang={lang}>
      <RevealRoot />
      <section className="home-hero-bg relative overflow-hidden rounded-card bg-gradient-to-br from-navy via-[#22408a] to-[#2a4a9c] p-5 text-white shadow-card sm:p-8 md:p-10">
        <span className="pointer-events-none absolute -right-14 -top-16 h-56 w-56 rounded-full bg-orange/25 blur-3xl" aria-hidden="true" />
        <span className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-white/10 blur-3xl" aria-hidden="true" />
        <div className="relative grid grid-cols-[minmax(0,1fr)] items-center gap-6 md:grid-cols-[1.4fr_1fr]">
          <div className="min-w-0">
            <Logo size={64} className="mb-4 drop-shadow-lg" />
            <h1 className="max-w-2xl text-2xl font-extrabold leading-tight sm:text-4xl">{c.h1}</h1>
            <p className="mt-2.5 max-w-xl text-sm text-white/85 sm:text-lg">{c.lead}</p>
            <InstallApp copy={c} pageUrl={`${BASE}/installer`} />
          </div>
          <div className="hidden justify-center md:flex" aria-hidden="true">
            <div className="rounded-[2.2rem] bg-white/10 p-5 ring-1 ring-white/20">
              <Logo size={150} />
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="steps">
        <h2 id="steps" className="mb-3 text-lg font-extrabold text-ink-strong sm:text-2xl">{c.stepsTitle}</h2>
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {c.steps.map((s, i) => (
            <li key={s.title} className="reveal flex gap-3 rounded-card bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover" style={delay(i)}>
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-navy text-sm font-extrabold text-white">{i + 1}</span>
              <div className="min-w-0">
                <p className="font-extrabold text-ink-strong">{s.title}</p>
                <p className="mt-0.5 text-sm text-ink-soft">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-8" aria-labelledby="perks">
        <h2 id="perks" className="mb-3 text-lg font-extrabold text-ink-strong sm:text-2xl">{c.perksTitle}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {c.perks.map((p, i) => {
            const { Icon, bg, fg } = PERK_LOOK[i % PERK_LOOK.length];
            return (
              <article key={p.title} className="reveal rounded-card bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover" style={delay(i)}>
                <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: bg, color: fg }}>
                  <Icon size={20} aria-hidden="true" />
                </span>
                <h3 className="mt-3 font-extrabold text-ink-strong">{p.title}</h3>
                <p className="mt-1 text-sm text-ink-soft">{p.text}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="reveal mt-8 flex items-start gap-3 rounded-card bg-success-soft p-4 sm:p-5">
        <ShieldCheck size={22} className="mt-0.5 shrink-0 text-success-dark" aria-hidden="true" />
        <div>
          <p className="font-extrabold text-ink-strong">{c.safeTitle}</p>
          <p className="mt-0.5 text-sm text-ink-soft">{c.safeText}</p>
        </div>
      </section>

      <section className="reveal mt-8 rounded-card bg-white p-5 text-center shadow-card sm:p-8">
        <h2 className="text-lg font-extrabold text-ink-strong sm:text-2xl">{c.webTitle}</h2>
        <p className="mx-auto mt-1.5 max-w-xl text-sm text-ink-soft">{c.webText}</p>
        <Link href={`/${lq}`} className="mt-4 inline-flex items-center rounded-full bg-navy px-5 py-2.5 text-sm font-extrabold text-white shadow-card transition hover:-translate-y-0.5 active:scale-95">
          {c.webButton}
        </Link>
      </section>
    </PublicShell>
  );
}
