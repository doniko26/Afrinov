// web/src/components/lang-switch.tsx
//
// [19/12/2026] v1 — Choix de la langue (FR / EN / PT) dans le pied de page des pages publiques : recharge la même page avec « ?lang= ».
// Les pages d'annonces, de catégories et de villes lisent déjà ce paramètre ; le français (par défaut) n'en a pas besoin.
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Lang } from '@/lib/types';

const LANGS: { code: Lang; label: string }[] = [
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'English' },
  { code: 'pt', label: 'Português' },
];

export function LangSwitch({ lang, label }: { lang: Lang; label: string }) {
  const pathname = usePathname() || '/';
  return (
    <nav aria-label={label} className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
      {LANGS.map((l) => (
        <Link
          key={l.code}
          href={l.code === 'fr' ? pathname : `${pathname}?lang=${l.code}`}
          hrefLang={l.code}
          aria-current={l.code === lang ? 'true' : undefined}
          className={`rounded-full px-3 py-1 text-xs font-bold transition active:scale-95 ${l.code === lang ? 'bg-navy text-white' : 'bg-blob text-ink-soft hover:text-navy'}`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
