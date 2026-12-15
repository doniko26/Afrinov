'use client';
import { LogOut, MoreHorizontal, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { LangMenu, NotificationBell } from '@/components/header-tools';
import { Logo } from '@/components/logo';
import { Avatar, cn, IconButton, Skeleton } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { BOTTOM_BAR, NAV, type NavGroup, type NavItem } from '@/lib/nav';
import { useAuth, useHydrated } from '@/lib/store';
import type { Me } from '@/lib/types';

function useVisibleNav(): NavGroup[] {
  const user = useAuth((s) => s.user);
  return useMemo(() => {
    const perms = user?.permissions ?? [];
    const ok = (p: string) => perms.includes(p) || perms.includes('*');
    return NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.permission || ok(i.permission)) })).filter((g) => g.items.length > 0);
  }, [user]);
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <Logo size={44} />
      <div className="leading-tight">
        <div className="text-lg font-extrabold tracking-wide text-[#17306B]">Occa’Z Market</div>
        <div className="text-[11px] font-bold uppercase tracking-widest text-[#E08700]">Admin</div>
      </div>
    </div>
  );
}

function NavLink({ item, active, onNavigate }: { item: NavItem; active: boolean; onNavigate?: () => void }) {
  const { t } = useT();
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={cn('flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-[15px] font-bold transition', active ? 'bg-primary text-white shadow-md shadow-primary/30' : 'text-ink-soft hover:bg-blob hover:text-ink-strong')}
    >
      <Icon className="size-5 shrink-0" />
      <span className="truncate">{t(item.label)}</span>
    </Link>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const groups = useVisibleNav();
  const pathname = usePathname();
  const { t } = useT();
  return (
    <nav className="space-y-5">
      {groups.map((g, i) => (
        <div key={i}>
          {g.label ? <div className="mb-1.5 px-3.5 text-[11px] font-extrabold uppercase tracking-widest text-muted">{t(g.label)}</div> : null}
          <div className="space-y-1">
            {g.items.map((it) => (
              <NavLink key={it.href} item={it} active={pathname === it.href || pathname.startsWith(`${it.href}/`)} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useT();
  const hydrated = useHydrated();
  const tokens = useAuth((s) => s.tokens);
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const logout = useAuth((s) => s.logout);
  const groups = useVisibleNav();
  const [drawer, setDrawer] = useState(false);

  // garde d'accès : il faut une session ET au moins un droit d'administration
  const staff = !!user?.permissions?.length;
  useEffect(() => {
    if (!hydrated) return;
    if (tokens && !staff) logout();
    else if (!tokens) router.replace('/login');
  }, [hydrated, tokens, staff, logout, router]);

  // rafraîchit les droits à chaque ouverture (un rôle a pu être modifié entre-temps)
  useEffect(() => {
    if (!hydrated || !tokens) return;
    api<Me>('/me')
      .then((me) => {
        if (!me.permissions?.length) {
          logout();
          return;
        }
        setUser(me);
      })
      .catch(() => undefined);
  }, [hydrated, tokens, setUser, logout]);

  useEffect(() => setDrawer(false), [pathname]);

  if (!hydrated || !tokens || !user || !staff) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-3">
          <Skeleton className="mx-auto size-16 rounded-3xl" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
    );
  }

  const flat = groups.flatMap((g) => g.items);
  const bottom = BOTTOM_BAR.map((h) => flat.find((i) => i.href === h)).filter((i): i is NavItem => !!i);
  const current = flat.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));

  const signOut = async () => {
    const refreshToken = tokens.refreshToken;
    logout();
    api('/auth/logout', { method: 'POST', body: { refreshToken } }).catch(() => undefined);
    router.replace('/login');
  };

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[280px_1fr]">
      {/* barre latérale (ordinateur) */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-white lg:flex">
        <div className="px-5 py-5">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <NavList />
        </div>
        <div className="border-t border-line p-4">
          <div className="flex items-center gap-3">
            <Link href="/profile" title={t('nav.profile')} className="group flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-1 transition hover:bg-blob">
              <Avatar name={user.displayName} src={user.avatarUrl} size={40} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-extrabold text-ink-strong">{user.displayName}</div>
                <div className="truncate text-xs text-ink-soft">{user.email}</div>
              </div>
            </Link>
            <IconButton label={t('login.logout')} onClick={signOut}>
              <LogOut className="size-5" />
            </IconButton>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        {/* barre supérieure : logo (mobile) · titre · langue · notifications */}
        <header className="sticky top-0 z-30 flex items-center gap-2.5 border-b border-line bg-white/90 px-3 py-2 backdrop-blur sm:px-6 lg:px-8">
          <Link href="/dashboard" aria-label="Occa’Z Market" className="anim-pop shrink-0 transition active:scale-90 lg:hidden">
            <Logo size={40} className="drop-shadow-md" />
          </Link>
          <div className="min-w-0 flex-1 truncate text-[17px] font-extrabold text-ink-strong max-[380px]:text-[15px] lg:text-xl">{current ? t(current.label) : 'Occa’Z Market'}</div>
          <div className="flex shrink-0 items-center gap-1.5">
            <LangMenu />
            <NotificationBell />
          </div>
        </header>

        <main className="mx-auto w-full min-w-0 max-w-[1400px] overflow-x-clip px-3 pb-28 pt-3 sm:px-6 sm:pt-5 lg:px-8 lg:pb-10 lg:pt-6">{children}</main>

        {/* barre du bas (mobile) */}
        <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 px-2 pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-lg items-stretch justify-around">
            {bottom.map((it) => {
              const active = pathname === it.href || pathname.startsWith(`${it.href}/`);
              const Icon = it.icon;
              return (
                <Link key={it.href} href={it.href} className={cn('flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-2xl px-0.5 py-1.5 text-[11px] font-bold max-[360px]:text-[9.5px] transition', active ? 'text-primary-dark' : 'text-muted')}>
                  <span className={cn('flex h-7 w-12 items-center justify-center rounded-full transition', active && 'bg-primary-soft')}>
                    <Icon className="size-5" />
                  </span>
                  <span className="max-w-full truncate">{t(it.href === '/dashboard' ? 'nav.home' : it.label)}</span>
                </Link>
              );
            })}
            <button onClick={() => setDrawer(true)} className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-2xl px-0.5 py-1.5 text-[11px] font-bold max-[360px]:text-[9.5px] text-muted">
              <span className="flex h-7 w-12 items-center justify-center rounded-full">
                <MoreHorizontal className="size-5" />
              </span>
              <span>{t('nav.more')}</span>
            </button>
          </div>
        </nav>
      </div>

      {/* tiroir de navigation (mobile) */}
      {drawer ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-[rgba(43,55,82,0.45)]" onClick={() => setDrawer(false)} style={{ animation: 'pop .2s ease-out both' }} />
          <div className="absolute inset-y-0 left-0 flex w-[84%] max-w-xs flex-col bg-white shadow-pop" style={{ animation: 'slide-in-left .28s cubic-bezier(.22,1,.36,1) both' }}>
            <div className="flex items-center justify-between px-5 py-4">
              <Brand />
              <IconButton label={t('common.close')} onClick={() => setDrawer(false)}>
                <X className="size-5" />
              </IconButton>
            </div>
            <div className="flex-1 overflow-y-auto px-3 pb-4">
              <NavList onNavigate={() => setDrawer(false)} />
            </div>
            <div className="flex items-center gap-3 border-t border-line p-4">
              <Link href="/profile" onClick={() => setDrawer(false)} className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-1 transition active:bg-blob">
                <Avatar name={user.displayName} src={user.avatarUrl} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-extrabold text-ink-strong">{user.displayName}</div>
                  <div className="truncate text-xs text-ink-soft">{user.email}</div>
                </div>
              </Link>
              <IconButton label={t('login.logout')} onClick={signOut}>
                <LogOut className="size-5" />
              </IconButton>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
