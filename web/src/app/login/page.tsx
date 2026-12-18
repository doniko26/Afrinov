'use client';
import { ArrowLeft, Eye, EyeOff, Loader2, Lock, Mail, ServerOff, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { CodeStep, type CodeChallenge } from './code-step';
import { LangMenu } from '@/components/header-tools';
import { LegalLinks } from '@/components/legal';
import { Logo } from '@/components/logo';
import { Button, Field, Input } from '@/components/ui';
import { useT } from '@/i18n';
import { api, errorText } from '@/lib/api';
import { toast, useAuth, useHydrated } from '@/lib/store';
import { useApiWakeup } from '@/lib/warmup';
import type { Me, Tokens } from '@/lib/types';

export default function LoginPage() {
  const router = useRouter();
  const { t } = useT();
  const hydrated = useHydrated();
  const tokens = useAuth((s) => s.tokens);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState<CodeChallenge | null>(null);
  const apiState = useApiWakeup();

  useEffect(() => {
    if (hydrated && tokens) router.replace('/dashboard');
  }, [hydrated, tokens, router]);

  /** Étape 1 sans `code` (envoi de l'e-mail), étape 2 avec. Renvoie faux en cas d'échec. */
  async function signIn(code?: string): Promise<boolean> {
    setBusy(true);
    try {
      const res = await api<CodeChallenge | { user: Me; tokens: Tokens }>('/auth/admin/login', { method: 'POST', body: { email: email.trim(), password, code }, auth: false });
      if ('codeRequired' in res) {
        setChallenge(res);
        return true;
      }
      // les droits sont relus avec la session ouverte avant d'enregistrer quoi que ce soit
      const me = await api<Me>('/me', { token: res.tokens.accessToken });
      if (!me.permissions?.length) {
        api('/auth/logout', { method: 'POST', body: { refreshToken: res.tokens.refreshToken }, token: res.tokens.accessToken }).catch(() => undefined);
        toast.error(t('login.forbidden'));
        return false;
      }
      useAuth.getState().setSession(res.tokens, me);
      router.replace('/dashboard');
      return true;
    } catch (err) {
      toast.error(errorText(err, t('common.error')));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void signIn();
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden p-4 pt-16 sm:pt-4">
      {/* décor : formes douces comme dans l'application mobile */}
      <div className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full bg-primary-tint/60 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -right-20 size-96 rounded-full bg-success-soft blur-3xl" />

      {/* retour vers le site public (accueil, annonces) */}
      <Link
        href="/"
        className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] z-10 inline-flex items-center gap-2 rounded-full border border-line bg-white/90 px-4 py-2 text-sm font-bold text-navy shadow-card backdrop-blur transition hover:-translate-y-0.5 hover:shadow-card-hover active:scale-95"
      >
        <ArrowLeft className="size-4" />
        {t('login.backToSite')}
      </Link>

      <div className="anim-rise relative w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo size={92} className="mb-3 drop-shadow-lg" />
          <h1 className="text-3xl font-extrabold tracking-wide text-[#17306B]">Occa’Z Market</h1>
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

        {challenge ? (
          <CodeStep challenge={challenge} busy={busy} onVerify={(code) => signIn(code)} onResend={async () => void (await signIn())} onBack={() => setChallenge(null)} />
        ) : (
          <form onSubmit={submit} className="space-y-4 rounded-[28px] border border-line bg-white p-6 shadow-card sm:p-8">
            <h2 className="text-xl font-extrabold text-ink-strong">{t('login.title')}</h2>
            <Field label={t('login.email')}>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" />
                <Input type="email" required autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className="pl-12" placeholder="nom@exemple.com" />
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
        )}

        <div className="mt-5 flex justify-center">{hydrated ? <LangMenu placement="up" /> : null}</div>
        <LegalLinks className="mt-4" />
      </div>
    </div>
  );
}
