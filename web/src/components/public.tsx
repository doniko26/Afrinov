import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatMoney } from '@/lib/format';
import { openInApp, pt, unitSuffix, type PublicCard } from '@/lib/public-api';
import type { Lang } from '@/lib/types';
import { Logo } from './logo';

/** Cadre commun des pages publiques : en-tête, contenu, pied de page. */
export function PublicShell({ lang, children }: { lang: Lang; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Logo size={36} />
            <span className="hidden text-lg font-extrabold tracking-[0.18em] text-navy sm:block">Occa’Z Market</span>
          </div>
          <a href={openInApp('search')} className="rounded-full bg-navy px-4 py-2 text-sm font-bold text-white shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover active:scale-95">
            {pt(lang, 'openApp')}
          </a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
      <footer className="border-t border-line bg-white py-6 text-center text-xs text-ink-soft">
        <div className="mx-auto max-w-6xl px-4">
          <div className="font-bold tracking-[0.18em] text-navy">Occa’Z Market</div>
          <p className="mt-1">{pt(lang, 'tagline')}</p>
          <p className="mt-3 flex justify-center gap-4">
            <Link href="/terms" className="hover:text-primary-dark">Conditions</Link>
            <Link href="/privacy" className="hover:text-primary-dark">Confidentialité</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}

/** Sur les cartes étroites, la devise peut passer à la ligne (le montant, lui, reste d'un bloc). */
export const wrapCurrency = (s: string) => s.replace(/(\d)[\u00a0\u202f](?=\D)/, '$1 ');

/** Grille de cartes d'annonces (cliquables, animées au survol). */
export function ListingGrid({ items, lang }: { items: PublicCard[]; lang: Lang }) {
  if (!items.length) return <p className="rounded-card bg-white p-8 text-center text-ink-soft shadow-card">{pt(lang, 'empty')}</p>;
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {items.map((l, i) => (
        <li key={l.id} style={{ animation: `rise .45s ease ${Math.min(i, 12) * 40}ms both` }}>
          <Link href={`/a/${l.reference}${lang === 'fr' ? '' : `?lang=${lang}`}`} className="group block overflow-hidden rounded-card bg-white shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-card-hover">
            <div className="relative aspect-[4/3] overflow-hidden bg-blob">
              {l.cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={l.cover.url || l.cover.thumbUrl}
                  // petite miniature sur grand écran, photo en pleine définition sur mobile (écrans très denses) : nette dans les deux cas
                  srcSet={l.cover.thumbUrl && l.cover.url && l.cover.thumbUrl !== l.cover.url ? `${l.cover.thumbUrl} 480w, ${l.cover.url} 1600w` : undefined}
                  sizes="(min-width: 1024px) 280px, (min-width: 640px) 33vw, 50vw"
                  alt={l.title}
                  loading={i < 4 ? 'eager' : 'lazy'}
                  decoding="async"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              ) : null}
              <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                {l.type === 'WANTED' ? <span className="rounded-full bg-navy px-2 py-0.5 text-[10px] font-extrabold uppercase text-white shadow">{pt(lang, 'wanted')}</span> : null}
                {l.badges.featured ? <span className="rounded-full bg-orange px-2 py-0.5 text-[10px] font-extrabold text-white shadow">★</span> : null}
                {l.badges.urgent ? <span className="rounded-full bg-danger px-2 py-0.5 text-[10px] font-extrabold text-white shadow">URGENT</span> : null}
              </div>
            </div>
            <div className="p-2.5 sm:p-3">
              <div className="line-clamp-2 text-sm font-bold text-ink-strong">{l.title}</div>
              <div className="mt-1 text-sm font-extrabold leading-tight text-navy sm:text-base">{wrapCurrency(l.type === 'WANTED'
                ? l.price ? `${pt(lang, 'budget')} : ${formatMoney(l.price.amount, l.price.currency, lang)}` : pt(lang, 'budgetOpen')
                : l.price ? `${formatMoney(l.price.amount, l.price.currency, lang)}${unitSuffix(lang, l.priceUnit)}` : '—')}</div>
              <div className="mt-0.5 truncate text-xs text-ink-soft">{[l.city?.name, l.category.name].filter(Boolean).join(' · ')}</div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
