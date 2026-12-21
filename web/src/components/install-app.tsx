// web/src/components/install-app.tsx
//
// [21/12/2026] v1 — Bloc « Installer l'application » de la page publique /installer : reconnaît le téléphone (Android, iPhone, ordinateur),
// met le bon bouton en avant, propose d'envoyer le lien par WhatsApp ou de le copier. Les liens viennent de lib/app-links.ts : tant qu'un
// lien n'est pas renseigné, son bouton affiche « Bientôt disponible » (désactivé) au lieu d'un lien mort.
'use client';

import { Check, Copy, Download, MessageCircle, Monitor, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { APK_URL, APP_STORE_URL, PLAY_STORE_URL } from '@/lib/app-links';
import { openInApp } from '@/lib/public-api';
import type { InstallCopy } from '@/content/install';

type Platform = 'unknown' | 'android' | 'ios' | 'desktop';

function detect(): Platform {
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  return 'desktop';
}

const btnBase = 'inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-2xl px-5 py-3 text-[15px] font-extrabold transition active:scale-[0.98] sm:w-auto';

export function InstallApp({ copy, pageUrl }: { copy: InstallCopy; pageUrl: string }) {
  const [platform, setPlatform] = useState<Platform>('unknown');
  const [copied, setCopied] = useState(false);
  useEffect(() => setPlatform(detect()), []);

  const androidUrl = PLAY_STORE_URL || APK_URL;
  const isPlay = Boolean(PLAY_STORE_URL);
  const showAndroid = platform !== 'ios';
  const showIos = platform === 'ios' || platform === 'desktop';

  const chip =
    platform === 'android' ? copy.detectedAndroid : platform === 'ios' ? copy.detectedIos : platform === 'desktop' ? copy.detectedDesktop : '';

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      window.prompt(copy.copyLink, pageUrl);
    }
  }

  return (
    <div className="relative z-10">
      <div className="mt-4 min-h-7">
        {chip ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white">
            {platform === 'desktop' ? <Monitor size={13} aria-hidden="true" /> : <Smartphone size={13} aria-hidden="true" />}
            {chip}
          </span>
        ) : null}
      </div>

      <div className="mt-3 flex flex-col items-stretch gap-2.5 sm:flex-row sm:flex-wrap">
        {showAndroid ? (
          androidUrl ? (
            <a
              href={androidUrl}
              {...(isPlay ? { rel: 'noopener' } : { download: '' })}
              className={`${btnBase} bg-white text-navy shadow-card hover:-translate-y-0.5 hover:shadow-card-hover`}
            >
              <Download size={19} aria-hidden="true" />
              {isPlay ? copy.androidPlay : copy.androidApk}
            </a>
          ) : (
            <span aria-disabled="true" className={`${btnBase} cursor-not-allowed bg-white/20 text-white/90`}>
              <Download size={19} aria-hidden="true" />
              {copy.android} · {copy.soon}
            </span>
          )
        ) : null}

        {showIos ? (
          APP_STORE_URL ? (
            <a href={APP_STORE_URL} rel="noopener" className={`${btnBase} bg-white text-navy shadow-card hover:-translate-y-0.5 hover:shadow-card-hover`}>
              <Smartphone size={19} aria-hidden="true" />
              App Store
            </a>
          ) : (
            <span aria-disabled="true" className={`${btnBase} cursor-not-allowed bg-white/20 text-white/90`}>
              <Smartphone size={19} aria-hidden="true" />
              {copy.ios} · {copy.soon}
            </span>
          )
        ) : null}
      </div>

      {!androidUrl && showAndroid ? <p className="mt-2.5 text-[13px] text-white/80">{copy.soonNote}</p> : null}
      {platform === 'ios' && !APP_STORE_URL ? <p className="mt-2.5 text-[13px] text-white/80">{copy.iosSoon}</p> : null}
      {platform === 'desktop' ? <p className="mt-2.5 text-[13px] text-white/80">{copy.desktopHint}</p> : null}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(`${copy.whatsappText} ${pageUrl}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-4 py-2.5 text-sm font-bold text-white transition hover:-translate-y-0.5 active:scale-[0.98] sm:w-auto"
        >
          <MessageCircle size={17} aria-hidden="true" />
          {copy.sendWhatsApp}
        </a>
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white/15 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/25 active:scale-[0.98] sm:w-auto"
        >
          {copied ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
          {copied ? copy.copied : copy.copyLink}
        </button>
      </div>

      {platform === 'android' || platform === 'ios' ? (
        <p className="mt-4 text-[13px] text-white/80">
          {copy.alreadyInstalled}{' '}
          <a href={openInApp('search')} className="font-extrabold text-white underline underline-offset-2">
            {copy.openApp}
          </a>
        </p>
      ) : null}
    </div>
  );
}
