'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Pencil,
  Activity,
  BadgeCheck,
  Briefcase,
  Camera,
  Check,
  CircleAlert,
  Eye,
  EyeOff,
  KeyRound,
  Languages,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  ShieldCheck,
  Smartphone,
  UserCircle2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Avatar, Badge, Button, Card, cn, Field, Input, LockFields, Segmented, Select, Skeleton, Textarea } from '@/components/ui';
import { LANGS, useT } from '@/i18n';
import { api, errorText } from '@/lib/api';
import { formatDate, relativeTime } from '@/lib/format';
import { toast, useAuth } from '@/lib/store';
import type { ActivityRow, GeoCity, GeoCountry, Lang, Me, SessionRow } from '@/lib/types';

type Tab = 'profile' | 'security' | 'activity';

interface Form {
  firstName: string;
  lastName: string;
  displayName: string;
  jobTitle: string;
  bio: string;
  phone: string;
  whatsappNumber: string;
  addressLine: string;
  neighborhood: string;
  postalCode: string;
  countryCode: string;
  cityId: string;
  locale: Lang;
}

function toForm(me: Me): Form {
  return {
    firstName: me.firstName ?? '',
    lastName: me.lastName ?? '',
    displayName: me.displayName ?? '',
    jobTitle: me.jobTitle ?? '',
    bio: me.bio ?? '',
    phone: me.phone ?? '',
    whatsappNumber: me.whatsappNumber ?? '',
    addressLine: me.addressLine ?? '',
    neighborhood: me.neighborhood ?? '',
    postalCode: me.postalCode ?? '',
    countryCode: me.countryCode ?? '',
    cityId: me.cityId ?? '',
    locale: me.locale ?? 'fr',
  };
}

/** Navigateur + système à partir du user-agent (sans dépendance). */
function parseUA(ua: string | null): { label: string; mobile: boolean } | null {
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /okhttp|Expo|ReactNative/i.test(ua) ? 'Occa’Z Market' : null;
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iOS/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
  const label = [browser, os].filter(Boolean).join(' · ');
  return { label: label || ua.slice(0, 40), mobile: /Android|iPhone|iPad|Mobile/.test(ua) };
}

function passwordChecks(pw: string) {
  return {
    length: pw.length >= 8,
    letter: /[A-Za-z]/.test(pw),
    digit: /\d/.test(pw),
    case: /[a-z]/.test(pw) && /[A-Z]/.test(pw),
  };
}

function SectionCard({ icon: Icon, title, hint, children, delay, className }: { icon: LucideIcon; title: string; hint?: string; children: ReactNode; delay?: number; className?: string }) {
  return (
    <Card delay={delay} className={cn('surface-static min-w-0 !rounded-[22px] sm:!p-6', className)}>
      <div className="mb-4 flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary-dark">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-extrabold text-ink-strong">{title}</h2>
          {hint ? <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{hint}</p> : null}
        </div>
      </div>
      {children}
    </Card>
  );
}

export default function ProfilePage() {
  const { t, lang } = useT();
  const [tab, setTab] = useState<Tab>('profile');
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me') });

  return (
    <div className="mx-auto w-full max-w-5xl min-w-0 space-y-3 sm:space-y-4">
      {me.isLoading || !me.data ? (
        <div className="space-y-3">
          <Skeleton className="h-52 w-full rounded-[28px]" />
          <Skeleton className="h-10 w-72 max-w-full rounded-full" />
          <Skeleton className="h-64 w-full rounded-[22px]" />
        </div>
      ) : (
        <>
          <Hero me={me.data} lang={lang} />
          <div className="anim-rise" style={{ animationDelay: '80ms' }}>
            <Segmented
              className="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'profile', label: t('profile.tab.profile') },
                { value: 'security', label: t('profile.tab.security') },
                { value: 'activity', label: t('profile.tab.activity') },
              ]}
            />
          </div>
          {tab === 'profile' ? <ProfileTab me={me.data} /> : null}
          {tab === 'security' ? <SecurityTab me={me.data} /> : null}
          {tab === 'activity' ? <ActivityTab /> : null}
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ en-tête */
function Hero({ me, lang }: { me: Me; lang: Lang }) {
  const { t } = useT();
  const qc = useQueryClient();
  const setUser = useAuth((s) => s.setUser);
  const fileRef = useRef<HTMLInputElement>(null);
  const perms = me.permissions ?? [];
  const full = perms.includes('*');

  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return api<{ avatarUrl: string }>('/me/avatar', { form });
    },
    onSuccess: (r) => {
      toast.success(t('profile.photoUpdated'));
      setUser({ ...useAuth.getState().user!, avatarUrl: r.avatarUrl });
      qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (e) => toast.error(errorText(e, t('common.error'))),
  });

  const pick = (file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error(t('profile.photoTooBig'));
    upload.mutate(file);
  };

  return (
    <Card className="surface-static !rounded-[28px] !p-0 overflow-hidden">
      <div className="relative h-24 bg-gradient-to-br from-[#17306B] via-primary-dark to-primary sm:h-32">
        <div className="absolute -right-8 -top-10 size-40 rounded-full bg-white/10 blur-sm" />
        <div className="absolute -bottom-12 left-1/3 size-32 rounded-full bg-white/10" />
      </div>
      <div className="px-4 pb-5 sm:px-6">
        <div className="-mt-12 flex flex-col gap-3 sm:-mt-14 sm:flex-row sm:items-end sm:gap-5">
          <div className="relative w-fit">
            <div className="rounded-full bg-white p-1 shadow-lg shadow-ink/15">
              <Avatar name={me.displayName} src={me.avatarUrl} size={96} />
            </div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={upload.isPending}
              aria-label={t('profile.photo')}
              title={t('profile.photo')}
              className="absolute bottom-1 right-1 flex size-9 items-center justify-center rounded-full bg-primary text-white shadow-md shadow-primary/40 transition active:scale-90 disabled:opacity-60"
            >
              {upload.isPending ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
            </button>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          <div className="min-w-0 flex-1 sm:pb-1">
            <h1 className="truncate text-xl font-extrabold text-ink-strong sm:text-2xl">{[me.firstName, me.lastName].filter(Boolean).join(' ') || me.displayName}</h1>
            <p className="truncate text-sm font-semibold text-ink-soft">{me.jobTitle || me.email}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {(me.roleDetails ?? []).map((r) => (
                <Badge key={r.key} tone="primary"><ShieldCheck className="size-3.5" /> {r.name}</Badge>
              ))}
              <Badge tone={me.emailVerified ? 'success' : 'warning'}>
                {me.emailVerified ? <BadgeCheck className="size-3.5" /> : <CircleAlert className="size-3.5" />} {me.emailVerified ? t('profile.verified') : t('profile.notVerified')}
              </Badge>
            </div>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-1 text-xs font-semibold text-ink-soft sm:grid-cols-2">
          {me.createdAt ? <span>{t('profile.memberSince', { date: formatDate(me.createdAt, lang) })}</span> : null}
          {me.lastLoginAt ? <span>{t('profile.lastLogin', { date: relativeTime(me.lastLoginAt, lang) })}</span> : null}
        </div>
        <div className="mt-3 rounded-2xl bg-primary-soft/70 px-3.5 py-2.5 text-xs font-semibold leading-relaxed text-primary-dark">
          {full ? t('profile.allAccess') : t('profile.accessBody', { n: perms.length })}
        </div>
      </div>
    </Card>
  );
}

/* -------------------------------------------------------------------- Profil */
function ProfileTab({ me }: { me: Me }) {
  const { t } = useT();
  const qc = useQueryClient();
  const setUser = useAuth((s) => s.setUser);
  const setLang = useAuth((s) => s.setLang);
  const baseline = useMemo(() => toForm(me), [me]);
  const [form, setForm] = useState<Form>(baseline);
  useEffect(() => setForm(baseline), [baseline]);
  // champs fermés par défaut : on ne saisit qu'après avoir appuyé sur « Modifier »
  const [editing, setEditing] = useState(false);

  const countries = useQuery({ queryKey: ['geo', 'countries'], queryFn: () => api<GeoCountry[]>('/geo/countries', { auth: false }), staleTime: 3_600_000 });
  const cities = useQuery({
    queryKey: ['geo', 'cities', form.countryCode],
    queryFn: () => api<GeoCity[]>(`/geo/countries/${form.countryCode}/cities`, { auth: false }),
    enabled: !!form.countryCode,
    staleTime: 3_600_000,
  });

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const dirty = (Object.keys(form) as (keyof Form)[]).some((k) => form[k] !== baseline[k]);
  const nameOk = form.displayName.trim().length >= 2 && form.displayName.trim().length <= 40;

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {};
      for (const k of Object.keys(form) as (keyof Form)[]) if (form[k] !== baseline[k]) body[k] = form[k];
      return api<Me>('/me', { method: 'PATCH', body });
    },
    onSuccess: (updated) => {
      toast.success(t('profile.saved'));
      setEditing(false);
      const current = useAuth.getState().user;
      if (current) setUser({ ...current, displayName: updated.displayName, avatarUrl: updated.avatarUrl, locale: updated.locale });
      if (updated.locale !== useAuth.getState().lang) setLang(updated.locale);
      qc.setQueryData(['me'], (old: Me | undefined) => ({ ...(old ?? updated), ...updated, permissions: old?.permissions ?? updated.permissions }));
      qc.invalidateQueries({ queryKey: ['me'] });
    },
    onError: (e) => toast.error(errorText(e, t('common.error'))),
  });

  return (
    <>
      {!editing ? (
        <div className="anim-rise flex items-center justify-between gap-3 rounded-[22px] border border-line bg-white px-4 py-3 shadow-sm">
          <span className="min-w-0 text-sm font-semibold text-ink-soft">{t('profile.readOnlyHint')}</span>
          <Button small variant="indigo" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>{t('common.edit')}</Button>
        </div>
      ) : null}
      <LockFields locked={!editing} className="space-y-3 sm:space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-2">
        <SectionCard icon={UserCircle2} title={t('profile.identity')} delay={60}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('profile.firstName')}>
              <Input value={form.firstName} maxLength={60} autoComplete="given-name" onChange={(e) => set('firstName', e.target.value)} />
            </Field>
            <Field label={t('profile.lastName')}>
              <Input value={form.lastName} maxLength={60} autoComplete="family-name" onChange={(e) => set('lastName', e.target.value)} />
            </Field>
            <Field label={t('profile.displayName')} hint={nameOk ? t('profile.displayNameHint') : t('profile.nameRequired')} className="sm:col-span-2">
              <Input value={form.displayName} maxLength={40} aria-invalid={!nameOk} className={cn(!nameOk && 'border-danger focus:border-danger focus:ring-danger/15')} onChange={(e) => set('displayName', e.target.value)} />
            </Field>
            <Field label={t('profile.jobTitle')} className="sm:col-span-2">
              <Input value={form.jobTitle} maxLength={80} placeholder={t('profile.jobTitlePlaceholder')} onChange={(e) => set('jobTitle', e.target.value)} />
            </Field>
            <Field label={t('profile.bio')} className="sm:col-span-2">
              <Textarea value={form.bio} maxLength={1000} rows={3} onChange={(e) => set('bio', e.target.value)} />
            </Field>
          </div>
        </SectionCard>

        <div className="min-w-0 space-y-3 sm:space-y-4">
          <SectionCard icon={Mail} title={t('profile.contact')} delay={100}>
            <div className="grid grid-cols-1 gap-3">
              <Field label={t('profile.email')} hint={t('profile.emailLocked')}>
                <div className="relative">
                  <Input value={me.email} disabled readOnly className="pr-11" />
                  <Lock className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
                </div>
              </Field>
              <Field label={t('profile.phone')} hint={t('profile.phoneHint')}>
                <Input type="tel" inputMode="tel" autoComplete="tel" value={form.phone} maxLength={30} placeholder="+33 6 12 34 56 78" onChange={(e) => set('phone', e.target.value)} />
              </Field>
              <Field label={t('profile.whatsapp')}>
                <Input type="tel" inputMode="tel" value={form.whatsappNumber} maxLength={20} placeholder="+224 6xx xx xx xx" onChange={(e) => set('whatsappNumber', e.target.value)} />
              </Field>
            </div>
          </SectionCard>

          <SectionCard icon={Languages} title={t('profile.preferences')} delay={140}>
            <Field label={t('profile.language')} hint={t('profile.languageHint')}>
              <Select value={form.locale} onChange={(e) => set('locale', e.target.value as Lang)}>
                {LANGS.map((l) => (
                  <option key={l.code} value={l.code}>{l.flag} {l.label}</option>
                ))}
              </Select>
            </Field>
          </SectionCard>
        </div>
      </div>

      <SectionCard icon={MapPin} title={t('profile.address')} delay={180}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label={t('profile.addressLine')} className="sm:col-span-2 lg:col-span-3">
            <Input value={form.addressLine} maxLength={200} autoComplete="street-address" onChange={(e) => set('addressLine', e.target.value)} />
          </Field>
          <Field label={t('common.country')}>
            <Select value={form.countryCode} onChange={(e) => setForm((f) => ({ ...f, countryCode: e.target.value, cityId: '' }))}>
              <option value="">{t('profile.chooseCountry')}</option>
              {(countries.data ?? []).map((c) => (
                <option key={c.code} value={c.code}>{c.flag ? `${c.flag} ` : ''}{c.name}</option>
              ))}
            </Select>
          </Field>
          <Field label={t('common.city')}>
            <Select value={form.cityId} disabled={!form.countryCode} onChange={(e) => set('cityId', e.target.value)}>
              <option value="">{t('profile.chooseCity')}</option>
              {(cities.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
              {form.cityId && !(cities.data ?? []).some((c) => c.id === form.cityId) && me.city ? <option value={me.city.id}>{me.city.name}</option> : null}
            </Select>
          </Field>
          <Field label={t('profile.postalCode')}>
            <Input value={form.postalCode} maxLength={20} autoComplete="postal-code" onChange={(e) => set('postalCode', e.target.value)} />
          </Field>
          <Field label={t('profile.neighborhood')} className="sm:col-span-2 lg:col-span-3">
            <Input value={form.neighborhood} maxLength={120} onChange={(e) => set('neighborhood', e.target.value)} />
          </Field>
        </div>
      </SectionCard>
      </LockFields>

      {/* barre d'enregistrement : visible tant qu'on est en modification */}
      {editing ? (
        <div className="anim-pop fixed inset-x-3 bottom-[calc(78px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-xl items-center gap-2 rounded-[22px] border border-line bg-white/95 p-2.5 pl-4 shadow-pop backdrop-blur lg:bottom-6">
          <span className="min-w-0 flex-1 truncate text-sm font-bold text-ink-strong">{dirty ? t('profile.unsaved') : t('profile.editing')}</span>
          <Button variant="ghost" small onClick={() => { setForm(baseline); setEditing(false); }} disabled={save.isPending}>{t('profile.discard')}</Button>
          <Button small loading={save.isPending} disabled={!nameOk || !dirty} icon={<Check className="size-4" />} onClick={() => save.mutate()}>{t('common.save')}</Button>
        </div>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ Sécurité */
function SecurityTab({ me }: { me: Me }) {
  const { t, lang } = useT();
  const qc = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);

  const checks = passwordChecks(next);
  const score = Object.values(checks).filter(Boolean).length + (next.length >= 12 ? 1 : 0);
  const level = score <= 2 ? 'weak' : score === 3 ? 'fair' : score === 4 ? 'good' : 'strong';
  const meterColor = { weak: 'bg-danger', fair: 'bg-warning', good: 'bg-primary', strong: 'bg-success' }[level];
  const valid = checks.length && checks.letter && checks.digit;
  const matches = next.length > 0 && next === confirm;
  const needsCurrent = me.hasPassword !== false;

  const change = useMutation({
    mutationFn: () => api('/auth/password/change', { method: 'POST', body: { currentPassword: needsCurrent ? current : undefined, newPassword: next } }),
    onSuccess: () => {
      toast.success(t('profile.passwordChanged'));
      setCurrent('');
      setNext('');
      setConfirm('');
      qc.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (e) => toast.error(errorText(e, t('common.error'))),
  });

  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => api<SessionRow[]>('/auth/sessions') });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/auth/sessions/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success(t('profile.revoked'));
      qc.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (e) => toast.error(errorText(e, t('common.error'))),
  });
  const revokeOthers = useMutation({
    mutationFn: () => api('/auth/sessions/revoke-others', { method: 'POST', body: {} }),
    onSuccess: () => {
      toast.success(t('profile.revokedOthers'));
      qc.invalidateQueries({ queryKey: ['sessions'] });
    },
    onError: (e) => toast.error(errorText(e, t('common.error'))),
  });
  const others = (sessions.data ?? []).filter((s) => !s.current);

  const ToggleEye = (
    <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? t('profile.hide') : t('profile.show')} className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-soft transition hover:bg-blob active:scale-90">
      {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </button>
  );

  return (
    <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-2">
      <SectionCard icon={KeyRound} title={t('profile.password')} hint={t('profile.passwordBody')} delay={60}>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid && matches && (!needsCurrent || current)) change.mutate();
          }}
        >
          {needsCurrent ? (
            <Field label={t('profile.currentPassword')}>
              <div className="relative">
                <Input type={show ? 'text' : 'password'} autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className="pr-11" />
                {ToggleEye}
              </div>
            </Field>
          ) : null}
          <Field label={t('profile.newPassword')}>
            <Input type={show ? 'text' : 'password'} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>

          {next ? (
            <div className="anim-pop space-y-2.5 rounded-2xl bg-bg p-3">
              <div className="flex items-center gap-1.5">
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className={cn('h-1.5 flex-1 rounded-full transition-colors', i < Math.max(1, Math.min(score, 4)) ? meterColor : 'bg-segment')} />
                ))}
              </div>
              <div className="text-xs font-bold text-ink-soft">{t('profile.strength', { level: t(`profile.strength.${level}` as const) })}</div>
              <ul className="grid grid-cols-1 gap-1 text-xs font-semibold sm:grid-cols-2">
                {(['length', 'letter', 'digit', 'case'] as const).map((k) => (
                  <li key={k} className={cn('flex items-center gap-1.5 transition-colors', checks[k] ? 'text-success-dark' : 'text-ink-soft')}>
                    <span className={cn('flex size-4 items-center justify-center rounded-full', checks[k] ? 'bg-success-soft' : 'bg-segment/70')}>
                      {checks[k] ? <Check className="size-3" /> : null}
                    </span>
                    {t(`profile.rule.${k}` as const)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <Field label={t('profile.confirmPassword')} hint={confirm && !matches ? t('profile.mismatch') : undefined}>
            <Input type={show ? 'text' : 'password'} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={cn(confirm && !matches && 'border-danger focus:border-danger focus:ring-danger/15')} />
          </Field>
          <Button type="submit" variant="indigo" className="w-full sm:w-auto" loading={change.isPending} disabled={!valid || !matches || (needsCurrent && !current)} icon={<Lock className="size-4" />}>
            {t('profile.changePassword')}
          </Button>
        </form>
      </SectionCard>

      <div className="min-w-0 space-y-3 sm:space-y-4">
        <SectionCard icon={Laptop} title={t('profile.sessions')} hint={t('profile.sessionsBody')} delay={100}>
          {sessions.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-16 w-full rounded-2xl" />
            </div>
          ) : (
            <ul className="space-y-2">
              {(sessions.data ?? []).map((s, i) => {
                const ua = parseUA(s.userAgent);
                const Icon = ua?.mobile ? Smartphone : Laptop;
                return (
                  <li key={s.id} className="anim-rise flex items-center gap-3 rounded-2xl border border-line bg-white p-3 shadow-sm" style={{ animationDelay: `${i * 50}ms` }}>
                    <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-2xl', s.current ? 'bg-success-soft text-success-dark' : 'bg-blob text-ink-soft')}>
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-extrabold text-ink-strong">{ua?.label ?? t('profile.unknownDevice')}</span>
                        {s.current ? <Badge tone="success">{t('profile.thisDevice')}</Badge> : null}
                      </div>
                      <div className="truncate text-xs text-ink-soft">
                        {t('profile.signedIn', { date: relativeTime(s.createdAt, lang) })}
                        {s.ip ? ` · ${s.ip}` : ''}
                      </div>
                    </div>
                    {!s.current ? (
                      <button
                        type="button"
                        onClick={() => revoke.mutate(s.id)}
                        disabled={revoke.isPending}
                        aria-label={t('profile.revoke')}
                        title={t('profile.revoke')}
                        className="flex size-9 shrink-0 items-center justify-center rounded-full text-danger-dark transition hover:bg-danger-soft active:scale-90 disabled:opacity-50"
                      >
                        <LogOut className="size-4" />
                      </button>
                    ) : null}
                  </li>
                );
              })}
              {others.length === 0 ? <li className="px-1 pt-1 text-xs font-semibold text-ink-soft">{t('profile.noOtherSessions')}</li> : null}
            </ul>
          )}
          {others.length > 0 ? (
            <Button variant="secondary" small className="mt-3 w-full sm:w-auto" loading={revokeOthers.isPending} icon={<LogOut className="size-4" />} onClick={() => revokeOthers.mutate()}>
              {t('profile.revokeOthers')}
            </Button>
          ) : null}
        </SectionCard>

        <SectionCard icon={ShieldCheck} title={t('profile.securityTips')} delay={140}>
          <ul className="space-y-2.5 text-sm leading-relaxed text-ink">
            {(['profile.tip1', 'profile.tip2', 'profile.tip3'] as const).map((k) => (
              <li key={k} className="flex items-start gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0 text-success-dark" />
                <span>{t(k)}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Activité */
function ActivityTab() {
  const { t, lang } = useT();
  const q = useQuery({ queryKey: ['activity'], queryFn: () => api<ActivityRow[]>('/me/activity') });
  const iconFor = (a: string): LucideIcon => (a.startsWith('auth.') ? KeyRound : a.startsWith('account.') ? UserCircle2 : a.startsWith('listing.') || a.startsWith('user.') ? ShieldCheck : Activity);
  return (
    <SectionCard icon={Activity} title={t('profile.activity')} hint={t('profile.activityBody')} delay={60}>
      {q.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full rounded-2xl" />)}
        </div>
      ) : (q.data ?? []).length === 0 ? (
        <p className="py-6 text-center text-sm font-semibold text-ink-soft">{t('profile.activityEmpty')}</p>
      ) : (
        <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[19px] before:top-2 before:w-px before:bg-line-strong">
          {(q.data ?? []).map((a, i) => {
            const Icon = iconFor(a.action);
            const ua = parseUA(a.userAgent);
            return (
              <li key={a.id} className="anim-rise relative flex items-start gap-3" style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
                <span className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary-dark ring-4 ring-white">
                  <Icon className="size-[18px]" />
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="break-all text-sm font-extrabold text-ink-strong">{a.action}</div>
                  <div className="text-xs text-ink-soft">
                    {formatDate(a.createdAt, lang, true)}
                    {ua ? ` · ${ua.label}` : ''}
                    {a.ip ? ` · ${a.ip}` : ''}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </SectionCard>
  );
}
