'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Bell, Bike, Check, CheckCheck, ChevronDown, Flag, Globe2, ListChecks, Megaphone, PartyPopper, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { cn } from '@/components/ui';
import { LANGS, useT, type TKey } from '@/i18n';
import { api } from '@/lib/api';
import { relativeTime } from '@/lib/format';
import { useAuth } from '@/lib/store';
import type { Dashboard, Lang, Paginated } from '@/lib/types';

/** Ferme un menu au clic extérieur et à la touche Échap. */
function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [ref, open, close]);
}

/* ------------------------------------------------------------ Sélecteur de langue */
/** Pastille « FR ▾ » qui ouvre la liste des langues : prend ~60 px au lieu de 3 boutons côte à côte. */
export function LangMenu({ placement = 'down' }: { placement?: 'down' | 'up' }) {
  const { t } = useT();
  const lang = useAuth((s) => s.lang);
  const setLang = useAuth((s) => s.setLang);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('lang.choose')}
        title={t('lang.choose')}
        className={cn('inline-flex h-10 items-center gap-1 rounded-full pl-2.5 pr-2 text-xs font-extrabold uppercase text-ink-strong ring-1 transition active:scale-95', open ? 'bg-primary-soft ring-primary/40' : 'bg-bg ring-line-strong hover:bg-blob')}
      >
        <Globe2 className="size-4 text-primary-dark" />
        {lang}
        <ChevronDown className={cn('size-3.5 text-ink-soft transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <div role="listbox" className={cn('anim-drop absolute z-50 w-44 overflow-hidden rounded-2xl border border-line bg-white p-1 shadow-pop', placement === 'down' ? 'right-0 top-full mt-2' : 'bottom-full left-0 mb-2 origin-bottom-left')}>
          {LANGS.map((l) => {
            const on = l.code === lang;
            return (
              <button
                key={l.code}
                role="option"
                aria-selected={on}
                onClick={() => {
                  setLang(l.code as Lang);
                  setOpen(false);
                }}
                className={cn('flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm font-bold transition', on ? 'bg-primary-soft text-primary-dark' : 'text-ink hover:bg-bg')}
              >
                <span className={cn('flex size-7 items-center justify-center rounded-lg text-[11px] font-extrabold uppercase', on ? 'bg-primary text-white' : 'bg-blob text-ink-soft')}>{l.code}</span>
                <span className="flex-1">{l.label}</span>
                {on ? <Check className="size-4" strokeWidth={3} /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ Notifications */
interface AdminNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
  data?: { adminPath?: string } | null;
}

const TODO_ITEMS: { key: keyof Dashboard['todo']; label: TKey; href: string; icon: LucideIcon; tone: string; permission: string }[] = [
  { key: 'pendingListings', label: 'dash.pendingListings', href: '/listings?status=PENDING_REVIEW', icon: ListChecks, tone: 'bg-warning-soft text-[#a86f0a]', permission: 'listings.view_all' },
  { key: 'openReports', label: 'dash.openReports', href: '/reports', icon: Flag, tone: 'bg-danger-soft text-danger-dark', permission: 'reports.view' },
  { key: 'pendingIdentity', label: 'dash.pendingIdentity', href: '/identity', icon: BadgeCheck, tone: 'bg-info-soft text-[#2f6bb3]', permission: 'users.verify_identity' },
  { key: 'pendingCouriers', label: 'dash.pendingCouriers', href: '/couriers', icon: Bike, tone: 'bg-primary-soft text-primary-dark', permission: 'couriers.manage' },
  { key: 'pendingPromotions', label: 'dash.pendingPromotions', href: '/promotions', icon: Megaphone, tone: 'bg-success-soft text-success-dark', permission: 'promotions.manage' },
];

/**
 * Cloche en haut à droite : badge = éléments à traiter (annonces à valider, signalements, pièces d'identité,
 * livreurs, promotions) + notifications personnelles non lues. Rafraîchie toutes les 90 s.
 */
export function NotificationBell() {
  const { t, lang } = useT();
  const can = useAuth((s) => s.can);
  const qc = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  const canTodo = can('dashboard.view');
  const todoQ = useQuery({
    // clé préfixée par « dashboard » : les pages qui invalident le tableau de bord rafraîchissent aussi la cloche
    queryKey: ['dashboard', 'bell'],
    queryFn: () => api<Dashboard>('/admin/dashboard', { query: { days: '7' } }),
    enabled: canTodo,
    refetchInterval: 90_000,
    staleTime: 30_000,
    select: (d) => d.todo,
  });
  const unreadQ = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => api<{ notifications: number; messages: number }>('/notifications/unread-count'),
    refetchInterval: 90_000,
    staleTime: 30_000,
  });
  const listQ = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: () => api<Paginated<AdminNotification>>('/notifications', { query: { page: 1, limit: 8 } }),
    enabled: open,
  });
  const markAll = useMutation({
    mutationFn: () => api('/notifications/read-all', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const markOne = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const todo = TODO_ITEMS.filter((i) => can(i.permission)).map((i) => ({ ...i, n: todoQ.data?.[i.key] ?? 0 })).filter((i) => i.n > 0);
  const todoTotal = todo.reduce((a, b) => a + b.n, 0);
  const unread = unreadQ.data?.notifications ?? 0;
  const badge = todoTotal + unread;
  const items = listQ.data?.items ?? [];

  // la cloche « sonne » quand le compteur augmente
  const prev = useRef(badge);
  const [ringKey, setRingKey] = useState(0);
  useEffect(() => {
    if (badge > prev.current) setRingKey((k) => k + 1);
    prev.current = badge;
  }, [badge]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t('bell.open')}
        title={t('bell.title')}
        className={cn('relative inline-flex size-10 items-center justify-center rounded-full ring-1 transition active:scale-95', open ? 'bg-primary-soft text-primary-dark ring-primary/40' : 'bg-bg text-ink-strong ring-line-strong hover:bg-blob')}
      >
        <Bell key={ringKey} className={cn('size-5', ringKey > 0 && 'anim-ring')} />
        {badge > 0 ? (
          <span className="anim-pop absolute -right-0.5 -top-0.5 flex min-w-[18px] items-center justify-center rounded-full bg-danger-dark px-1 text-[10px] font-extrabold leading-[18px] text-white ring-2 ring-white">{badge > 99 ? '99+' : badge}</span>
        ) : null}
      </button>

      {open ? (
        <div role="dialog" aria-label={t('bell.title')} className="anim-drop absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-3xl border border-line bg-white shadow-pop">
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 className="text-base font-extrabold text-ink-strong">{t('bell.title')}</h2>
            {unread > 0 ? (
              <button onClick={() => markAll.mutate()} className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-1 text-xs font-bold text-primary-dark transition active:scale-95">
                <CheckCheck className="size-3.5" />
                {t('bell.markAll')}
              </button>
            ) : null}
          </div>

          <div className="max-h-[min(70dvh,30rem)] overflow-y-auto p-2">
            {canTodo ? (
              <section className="mb-1">
                <h3 className="px-2 pb-1 pt-1 text-[11px] font-extrabold uppercase tracking-widest text-muted">{t('bell.todo')}</h3>
                {todo.length === 0 ? (
                  <div className="flex items-center gap-2.5 rounded-2xl bg-success-soft px-3 py-2.5 text-sm font-bold text-success-dark">
                    <PartyPopper className="size-5" />
                    {t('bell.empty')}
                  </div>
                ) : (
                  <ul className="space-y-1">
                    {todo.map((i) => {
                      const Icon = i.icon;
                      return (
                        <li key={i.key}>
                          <Link href={i.href} onClick={close} className="flex items-center gap-3 rounded-2xl px-2 py-2 transition hover:bg-bg active:scale-[0.99]">
                            <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', i.tone)}>
                              <Icon className="size-[18px]" />
                            </span>
                            <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink-strong">{t(i.label)}</span>
                            <span className="rounded-full bg-ink-strong px-2 py-0.5 text-xs font-extrabold text-white">{i.n}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ) : null}

            <section>
              <h3 className="px-2 pb-1 pt-2 text-[11px] font-extrabold uppercase tracking-widest text-muted">{t('bell.mine')}</h3>
              {listQ.isLoading ? (
                <div className="space-y-2 px-2 py-1">
                  <div className="skeleton h-10" />
                  <div className="skeleton h-10" />
                </div>
              ) : items.length === 0 ? (
                <p className="px-3 py-4 text-center text-sm font-semibold text-ink-soft">{t('bell.none')}</p>
              ) : (
                <ul className="space-y-0.5">
                  {items.map((n) => (
                    <li key={n.id}>
                      <button onClick={() => { if (!n.readAt) markOne.mutate(n.id); if (n.data?.adminPath) { close(); router.push(n.data.adminPath); } }} className={cn('flex w-full items-start gap-2.5 rounded-2xl px-2 py-2 text-left transition hover:bg-bg', !n.readAt && 'bg-primary-soft/50')}>
                        <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-primary')} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-extrabold text-ink-strong">{n.title}</span>
                          <span className="line-clamp-2 text-xs text-ink-soft">{n.body}</span>
                          <span className="mt-0.5 block text-[11px] font-semibold text-muted">{relativeTime(n.createdAt, lang)}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </div>
  );
}
