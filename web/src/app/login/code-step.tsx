'use client';
import { ArrowLeft, MailCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Button, cn } from '@/components/ui';
import { useT } from '@/i18n';

export interface CodeChallenge {
  codeRequired: true;
  email: string;
  resendSeconds: number;
  ttlMinutes: number;
}

/** Deuxième étape de la connexion : 6 cases (un seul champ réel : collage et saisie automatique fonctionnent). */
export function CodeStep({ challenge, busy, onVerify, onResend, onBack }: {
  challenge: CodeChallenge;
  busy: boolean;
  onVerify: (code: string) => Promise<boolean>;
  onResend: () => Promise<void>;
  onBack: () => void;
}) {
  const { t } = useT();
  const [code, setCode] = useState('');
  const [focused, setFocused] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [wait, setWait] = useState(challenge.resendSeconds);

  useEffect(() => setWait(challenge.resendSeconds), [challenge]);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function verify(value: string) {
    if (value.length !== 6 || busy) return;
    if (!(await onVerify(value))) {
      setCode('');
      setWrong(true);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void verify(code);
  }

  return (
    <form onSubmit={submit} className="anim-rise space-y-4 rounded-[28px] border border-line bg-white p-5 shadow-card sm:p-8">
      <div className="flex flex-col items-center text-center">
        <span className="mb-3 flex size-14 items-center justify-center rounded-full bg-success-soft text-success-dark">
          <MailCheck className="size-7" />
        </span>
        <h2 className="text-xl font-extrabold text-ink-strong">{t('login.codeTitle')}</h2>
        <p className="mt-1 break-words text-sm text-ink-soft">{t('login.codeBody', { email: challenge.email, minutes: challenge.ttlMinutes })}</p>
      </div>

      <div className="relative">
        <input
          value={code}
          onChange={(e) => {
            const next = e.target.value.replace(/\D/g, '').slice(0, 6);
            setCode(next);
            setWrong(false);
            if (next.length === 6) void verify(next); // validation automatique au 6e chiffre
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          aria-label={t('login.codeTitle')}
          aria-invalid={wrong}
          className="absolute inset-0 z-10 size-full cursor-text text-base opacity-0"
        />
        <div aria-hidden className="grid grid-cols-6 gap-1.5 sm:gap-2">
          {Array.from({ length: 6 }, (_, i) => (
            <span
              key={i}
              className={cn(
                'flex h-12 items-center justify-center rounded-xl border-2 text-2xl font-extrabold text-ink-strong transition sm:h-14',
                wrong ? 'border-danger bg-danger-soft' : focused && i === Math.min(code.length, 5) ? 'border-primary ring-4 ring-primary/15' : code[i] ? 'border-primary-tint bg-primary-soft' : 'border-line-strong',
              )}
            >
              {code[i] ?? ''}
            </span>
          ))}
        </div>
      </div>

      <Button type="submit" loading={busy} className="w-full" disabled={code.length !== 6}>
        {t('login.verify')}
      </Button>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm font-bold text-ink-soft hover:text-ink">
          <ArrowLeft className="size-4" />
          {t('login.back')}
        </button>
        <button type="button" disabled={wait > 0 || busy} onClick={() => void onResend()} className="text-sm font-bold text-primary-dark disabled:text-muted">
          {wait > 0 ? t('login.resendIn', { s: wait }) : t('login.resend')}
        </button>
      </div>
      <p className="text-center text-xs text-ink-soft">{t('login.spam')}</p>
    </form>
  );
}
