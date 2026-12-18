'use client';

import { useEffect, useMemo, useState } from 'react';
import { API_URL } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import type { Lang } from '@/lib/types';

interface Offer {
  currency: string;
  pricePerDay: number;
  pricePerWeek: number | null;
  pricePerMonth: number | null;
  securityDeposit: number | null;
  minDays: number;
  maxDays: number;
  withDriver: boolean;
  mileageLimitKm: number | null;
  pickupNote: string | null;
  instantBooking: boolean;
}
interface Quote {
  available: boolean;
  total: number;
  days: number;
  months: number;
  weeks: number;
  extraDays: number;
  saving: number;
}

export interface RentalLabels {
  title: string; hint: string; day: string; week: string; month: string; deposit: string; minDuration: string; maxDuration: string; nDays: string;
  mileage: string; unlimited: string; mileageLimit: string; withDriver: string; instant: string; pickDates: string; start: string; end: string;
  total: string; checking: string; free: string; taken: string; saving: string; error: string; book: string;
  unitMonth: string; unitMonths: string; unitWeek: string; unitWeeks: string; unitDay: string; unitDays: string;
  busyTitle: string; busyNone: string; pickup: string;
}

interface Props {
  listingRef: string;
  lang: Lang;
  offer: Offer;
  busy: { start: string; end: string }[];
  labels: RentalLabels;
  /** lien https qui ouvre l'annonce dans l'application */
  appHref: string;
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (value: string, n: number) => {
  const d = new Date(`${value}T00:00:00`);
  d.setDate(d.getDate() + n);
  return iso(d);
};

/** Tarifs d'un véhicule à louer + simulateur de prix et de disponibilité (le calcul fait foi côté serveur). */
export function RentalPlanner({ listingRef, lang, offer, busy, labels, appHref }: Props) {
  const todayIso = useMemo(() => iso(new Date()), []);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!start || !end) {
      setQuote(null);
      setState('idle');
      return;
    }
    const ctrl = new AbortController();
    setState('loading');
    fetch(`${API_URL}/listings/${encodeURIComponent(listingRef)}/rental/quote?start=${start}&end=${end}`, { headers: { 'x-lang': lang, Accept: 'application/json' }, signal: ctrl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          setQuote(null);
          setMessage(typeof body?.message === 'string' ? body.message : labels.error);
          setState('error');
          return;
        }
        setQuote(body as Quote);
        setState('idle');
      })
      .catch((e: unknown) => {
        if ((e as { name?: string })?.name === 'AbortError') return;
        setQuote(null);
        setMessage(labels.error);
        setState('error');
      });
    return () => ctrl.abort();
  }, [start, end, listingRef, lang, labels.error]);

  const money = (n: number) => formatMoney(n, offer.currency, lang).replace(/(\d)[\u00a0\u202f](?=\D)/, '$1 ');
  const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
  const parts = quote
    ? [quote.months ? plural(quote.months, labels.unitMonth, labels.unitMonths) : '', quote.weeks ? plural(quote.weeks, labels.unitWeek, labels.unitWeeks) : '', quote.extraDays ? plural(quote.extraDays, labels.unitDay, labels.unitDays) : ''].filter(Boolean)
    : [];

  const tiles: { label: string; value: number | null; hot?: boolean }[] = [
    { label: labels.day, value: offer.pricePerDay },
    { label: labels.week, value: offer.pricePerWeek },
    { label: labels.month, value: offer.pricePerMonth },
  ];

  return (
    <section className="overflow-hidden rounded-card bg-white shadow-card" style={{ animation: 'rise .5s ease .12s both' }}>
      <div className="bg-gradient-to-r from-navy to-primary-dark px-5 py-4 text-white">
        <h2 className="text-base font-extrabold sm:text-lg">🚗 {labels.title}</h2>
        <p className="mt-0.5 text-xs text-white/80">{labels.hint}</p>
      </div>

      <div className="grid grid-cols-3 gap-2 p-4">
        {tiles.map((t, i) => (
          <div
            key={t.label}
            className={`min-w-0 rounded-2xl p-2.5 text-center ${t.value === null ? 'bg-blob/60 opacity-60' : 'bg-blob'}`}
            style={{ animation: `pop .4s ease ${i * 80}ms both` }}
          >
            <div className="text-[11px] font-bold uppercase tracking-wide text-ink-soft">{t.label}</div>
            <div className="mt-1 break-words text-[13px] font-extrabold leading-tight text-navy sm:text-base">{t.value === null ? '—' : money(t.value)}</div>
          </div>
        ))}
      </div>

      <ul className="flex flex-wrap gap-1.5 px-4 pb-3 text-[11px] font-bold">
        {offer.withDriver ? <li className="rounded-full bg-info-soft px-2.5 py-1 text-navy">🧑‍✈️ {labels.withDriver}</li> : null}
        {offer.instantBooking ? <li className="rounded-full bg-success-soft px-2.5 py-1 text-success-dark">⚡ {labels.instant}</li> : null}
        <li className="rounded-full bg-blob px-2.5 py-1 text-ink">🛣️ {labels.mileage} : {offer.mileageLimitKm ? `${offer.mileageLimitKm} ${labels.mileageLimit}` : labels.unlimited}</li>
        {offer.securityDeposit ? <li className="rounded-full bg-blob px-2.5 py-1 text-ink">🔒 {labels.deposit} : {money(offer.securityDeposit)}</li> : null}
        <li className="rounded-full bg-blob px-2.5 py-1 text-ink">⏱️ {labels.minDuration} : {offer.minDays} {labels.nDays}</li>
        <li className="rounded-full bg-blob px-2.5 py-1 text-ink">📅 {labels.maxDuration} : {offer.maxDays} {labels.nDays}</li>
      </ul>
      {offer.pickupNote ? <p className="px-4 pb-3 text-xs text-ink-soft">📍 {labels.pickup} : {offer.pickupNote}</p> : null}

      <div className="border-t border-line p-4">
        <h3 className="text-sm font-extrabold text-ink-strong">{labels.pickDates}</h3>
        <div className="mt-2 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
          <label className="block min-w-0 text-xs font-bold text-ink-soft">
            {labels.start}
            <input
              type="date"
              value={start}
              min={todayIso}
              onChange={(e) => {
                const v = e.target.value;
                setStart(v);
                if (v && end && end <= v) setEnd('');
              }}
              className="mt-1 block w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2.5 text-sm font-semibold text-ink-strong outline-none focus:border-primary"
            />
          </label>
          <label className="block min-w-0 text-xs font-bold text-ink-soft">
            {labels.end}
            <input
              type="date"
              value={end}
              min={start ? addDays(start, Math.max(1, offer.minDays)) : addDays(todayIso, 1)}
              max={start ? addDays(start, offer.maxDays) : undefined}
              onChange={(e) => setEnd(e.target.value)}
              className="mt-1 block w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2.5 text-sm font-semibold text-ink-strong outline-none focus:border-primary"
            />
          </label>
        </div>

        <div aria-live="polite" className="mt-3 min-h-14">
          {state === 'loading' ? <p className="animate-pulse text-sm text-ink-soft">{labels.checking}</p> : null}
          {state === 'error' ? <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-dark">{message}</p> : null}
          {quote && state === 'idle' ? (
            <div className="rounded-2xl bg-blob p-3.5" style={{ animation: 'pop .35s ease both' }}>
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink-soft">{labels.total} · {plural(quote.days, labels.unitDay, labels.unitDays)}</div>
                  <div className="break-words text-2xl font-extrabold text-navy">{money(quote.total)}</div>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold ${quote.available ? 'bg-success-soft text-success-dark' : 'bg-danger-soft text-danger-dark'}`}>
                  {quote.available ? labels.free : labels.taken}
                </span>
              </div>
              {parts.length ? <div className="mt-1 text-xs text-ink-soft">= {parts.join(' + ')}</div> : null}
              {quote.saving > 0 ? <div className="mt-1 text-xs font-bold text-success-dark">🎉 {labels.saving} {money(quote.saving)}</div> : null}
            </div>
          ) : null}
        </div>

        <a
          href={appHref}
          className="mt-2 block rounded-2xl bg-navy px-5 py-3.5 text-center text-base font-extrabold text-white shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover active:scale-[.98]"
        >
          {labels.book}
        </a>
      </div>

      <div className="border-t border-line p-4">
        <h3 className="text-sm font-extrabold text-ink-strong">{labels.busyTitle}</h3>
        {busy.length ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {busy.slice(0, 12).map((b) => (
              <li key={`${b.start}-${b.end}`} className="rounded-full bg-danger-soft px-2.5 py-1 text-[11px] font-bold text-danger-dark">
                {formatDate(b.start, lang)} → {formatDate(b.end, lang)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-ink-soft">{labels.busyNone}</p>
        )}
      </div>
    </section>
  );
}
