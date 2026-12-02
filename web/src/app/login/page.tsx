'use client';
import { Eye, EyeOff, Loader2, Lock, Mail, ServerOff, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { LegalLinks } from '@/components/legal';
import { Logo } from '@/components/logo';
import { Button, Field, Input } from '@/components/ui';
import { LANGS, useT } from '@/i18n';
import { api, errorText } from '@/lib/api';
import { toast, useAuth, useHydrated } from '@/lib/store';
import { useApiWakeup } from '@/lib/warmup';
import type { Me, Tokens } from '@/lib/types';

export default function LoginPage() {
  const router = useRouter();
  const { t } = useT();
  const hydrated = useHydrated();
  const tokens = useAuth((s) => s.tokens);
  const lang = useAuth((s) => s.lang);
  const setLang = useAuth((s) => s.setLang);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const apiState = useApiWakeup();

  useEffect(() => {
    if (hydrated && tokens) router.replace('/dashboard');
  }, [hydrated, tokens, router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api<{ user: Me; tokens: Tokens }>('/auth/login', { method: 'POST', body: { email: email.trim(), password }, auth: false });
      useAuth.getState().setSession(res.tokens, res.user);
      const me = await api<Me>('/me');
      if (!me.permissions?.length) {
        useAuth.getState().logout();
        toast.error(t('login.forbidden'));
        return;
      }
      useAuth.getState().setUser(me);
      router.replace('/dashboard');
    } catch (err) {
      toast.error(errorText(err, t('common.error')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden p-4">
      {/* décor : formes douces comme dans l'application mobile */}
      <div className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full bg-primary-tint/60 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-20 size-96 rounded-full bg-success-soft blur-3xl" />

      <div className="anim-rise relative w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo size={92} className="mb-3 drop-shadow-lg" />
          <h1 className="text-3xl font-extrabold tracking-wide text-[#17306B]">AFRINOV</h1>
          <p className="mt-1 text-sm font-semibold text-ink-soft">{t('login.subtitle')}</p>
        </div>

        {(apiState === 'waking' || apiState === 'down') && (
          <div
            role="status"
            className={`anim-rise mb-4 flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold ${
              apiState === 'waking' ? 'border-primary-tint bg-primary-soft text-primary-dark' : 'border-danger/30 bg-danger-soft text-danger-dark'
            }`}
          >
            {apiState === 'waking' ? <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" /> : <ServerOff className="mt-0.5 size-4 shrink-0" />}
            <span>{apiState === 'waking' ? t('server.waking') : t('server.down')}</span>
          </div>
        )}

        <form onSubmit={submit} className="space-y-4 rounded-[28px] border border-line bg-white p-6 shadow-card sm:p-8">
          <h2 className="text-xl font-extrabold text-ink-strong">{t('login.title')}</h2>
          <Field label={t('login.email')}>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
              <Input type="email" required autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className="pl-12" placeholder="admin@afrinov.com" />
            </div>
          </Field>
          <Field label={t('login.password')}>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
              <Input type={show ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="pl-12 pr-12" />
              <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? t('login.hide') : t('login.show')} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-muted hover:bg-blob">
                {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
              </button>
            </div>
          </Field>
          <Button type="submit" loading={busy} className="w-full" disabled={!email || !password}>
            {t('login.submit')}
          </Button>
          <p className="flex items-center justify-center gap-2 text-center text-xs font-semibold text-ink-soft">
            <ShieldCheck className="size-4 shrink-0 text-success" />
            {t('login.secure')}
          </p>
        </form>

        <div className="mt-5 flex justify-center gap-2">
          {LANGS.map((l) => (
            <button key={l.code} onClick={() => setLang(l.code)} className={`rounded-full px-3 py-1.5 text-sm font-bold transition ${lang === l.code ? 'bg-white text-ink-strong shadow-sm' : 'text-ink-soft'}`}>
              {l.flag} {l.label}
            </button>
          ))}
        </div>
        <LegalLinks className="mt-4" />
      </div>
    </div>
  );
}
