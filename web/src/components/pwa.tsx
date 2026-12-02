'use client';
import { Download, Share, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useT } from '@/i18n';
import { Button } from './ui';
import { Logo } from './logo';

const DISMISS_KEY = 'afrinov.pwa.dismissed';
const DISMISS_DAYS = 7;

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    return Date.now() - at < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/** Enregistre le service worker (production uniquement, pour ne pas gêner le développement). */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }, []);
  return null;
}

/** Carte « Installer l'application » : Android/desktop via l'invite native, iPhone via une astuce Partager. */
export function InstallPrompt() {
  const { t } = useT();
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
    if (standalone || recentlyDismissed()) return;

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
    if (isIos) {
      setIos(true);
      const timer = setTimeout(() => setVisible(true), 4000);
      return () => clearTimeout(timer);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as InstallEvent);
      setTimeout(() => setVisible(true), 2500);
    };
    const onInstalled = () => setVisible(false);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  function dismiss() {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* stockage indisponible : la carte reviendra, sans conséquence */
    }
  }

  async function install() {
    if (!evt) return;
    await evt.prompt();
    const choice = await evt.userChoice;
    setEvt(null);
    if (choice.outcome === 'accepted') setVisible(false);
    else dismiss();
  }

  if (!visible || (!evt && !ios)) return null;
  return (
    <div className="anim-rise fixed inset-x-3 bottom-20 z-40 mx-auto max-w-md rounded-[24px] border border-line bg-white p-4 shadow-card lg:inset-x-auto lg:bottom-6 lg:right-6 lg:mx-0 lg:w-96">
      <button onClick={dismiss} aria-label={t('common.close')} className="absolute right-3 top-3 rounded-full p-1.5 text-muted hover:bg-blob">
        <X className="size-4" />
      </button>
      <div className="flex items-start gap-3 pr-6">
        <Logo size={48} className="shrink-0" />
        <div className="min-w-0">
          <p className="font-extrabold text-ink-strong">{t('pwa.installTitle')}</p>
          <p className="mt-0.5 text-sm font-semibold text-ink-soft">{ios ? t('pwa.iosHint') : t('pwa.installBody')}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        {ios ? (
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-primary-dark">
            <Share className="size-4" />
            {t('pwa.iosShare')}
          </span>
        ) : (
          <>
            <Button variant="ghost" small onClick={dismiss}>
              {t('pwa.later')}
            </Button>
            <Button variant="indigo" small icon={<Download className="size-4" />} onClick={install}>
              {t('pwa.install')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
