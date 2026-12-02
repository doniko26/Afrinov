'use client';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { Logo } from '@/components/logo';
import { LANGS } from '@/i18n';
import { LEGAL } from '@/lib/legal-config';
import { LEGAL_DOCS, LEGAL_LABELS, type LegalKind } from '@/lib/legal-content';
import { useAuth, useHydrated } from '@/lib/store';

const KINDS: { kind: LegalKind; href: string }[] = [
  { kind: 'privacy', href: '/privacy' },
  { kind: 'terms', href: '/terms' },
  { kind: 'delete', href: '/delete-account' },
];

export function LegalLinks({ className = '' }: { className?: string }) {
  const lang = useAuth((s) => s.lang);
  const L = LEGAL_LABELS[lang];
  return (
    <nav className={`flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs font-semibold text-ink-soft ${className}`}>
      {KINDS.map((k) => (
        <Link key={k.kind} href={k.href} className="underline-offset-2 hover:text-primary hover:underline">
          {L[k.kind]}
        </Link>
      ))}
    </nav>
  );
}

export function LegalPage({ kind }: { kind: LegalKind }) {
  const hydrated = useHydrated();
  const lang = useAuth((s) => s.lang);
  const setLang = useAuth((s) => s.setLang);
  const l = hydrated ? lang : 'fr';
  const doc = LEGAL_DOCS[kind][l];
  const L = LEGAL_LABELS[l];

  return (
    <div className="min-h-dvh bg-bg px-4 pb-16 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <header className="flex items-center justify-between gap-3 py-3">
          <Link href="/login" className="flex items-center gap-2 text-sm font-bold text-ink-soft hover:text-primary">
            <ArrowLeft className="size-4" /> {L.back}
          </Link>
          <Logo size={36} />
        </header>

        <div className="mt-2 flex flex-wrap gap-2">
          {LANGS.map((x) => (
            <button key={x.code} onClick={() => setLang(x.code)} className={`rounded-full px-3 py-1.5 text-sm font-bold transition ${l === x.code ? 'bg-white text-ink-strong shadow-sm' : 'text-ink-soft'}`}>
              {x.flag} {x.label}
            </button>
          ))}
        </div>

        <main className="anim-rise mt-4 rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)] sm:p-8">
          <h1 className="text-2xl font-extrabold text-ink-strong sm:text-3xl">{doc.title}</h1>
          <p className="mt-1 text-xs font-semibold text-muted">
            {L.updated} : {LEGAL.updated}
          </p>
          <p className="mt-4 text-[15px] leading-relaxed text-ink">{doc.intro}</p>

          <div className="mt-6 space-y-6">
            {doc.sections.map((s) => (
              <section key={s.h}>
                <h2 className="text-base font-extrabold text-ink-strong sm:text-lg">{s.h}</h2>
                {s.p?.map((p, i) => (
                  <p key={i} className="mt-2 text-[15px] leading-relaxed text-ink">{p}</p>
                ))}
                {s.ul && (
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-ink marker:text-primary">
                    {s.ul.map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          {kind === 'delete' && (
            <a href={`mailto:${LEGAL.email}?subject=${encodeURIComponent(doc.title)}`} className="mt-6 inline-flex w-full items-center justify-center rounded-full bg-danger px-5 py-3 text-sm font-bold text-white sm:w-auto">
              {LEGAL.email}
            </a>
          )}
        </main>

        <LegalLinks className="mt-6" />
      </div>
    </div>
  );
}
