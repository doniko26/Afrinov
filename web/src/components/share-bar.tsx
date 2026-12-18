'use client';

import { useEffect, useState } from 'react';

interface Props {
  /** chemin de la page à partager (ex. /a/ABC123), sans domaine */
  path: string;
  /** domaine public du site (NEXT_PUBLIC_SITE_URL) ; à défaut, le domaine de la page ouverte */
  siteUrl: string;
  /** texte qui accompagne le lien (titre, prix…) */
  text: string;
  labels: { share: string; whatsapp: string; copy: string; copied: string; more: string };
}

/** Barre de partage : WhatsApp (canal n°1 en Afrique de l'Ouest), copie du lien et menu de partage du téléphone. */
export function ShareBar({ path, siteUrl, text, labels }: Props) {
  const [origin, setOrigin] = useState(siteUrl);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    if (!siteUrl) setOrigin(window.location.origin);
    setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, [siteUrl]);

  const url = `${origin}${path}`;
  const waHref = `https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // vieux navigateurs : repli par un champ temporaire
      try {
        const el = document.createElement('textarea');
        el.value = url;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      } catch {
        return;
      }
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };

  const share = async () => {
    try {
      await navigator.share({ title: text, text, url });
    } catch {
      /* partage annulé par le visiteur */
    }
  };

  return (
    <div className="rounded-card bg-white p-4 shadow-card" role="group" aria-label={labels.share}>
      <div className="mb-2 text-xs font-extrabold uppercase tracking-wide text-ink-soft">{labels.share}</div>
      <div className="flex flex-wrap gap-2">
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 py-2.5 text-sm font-extrabold text-white shadow-card transition hover:-translate-y-0.5 hover:shadow-card-hover active:scale-95 sm:w-auto"
        >
          <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor" aria-hidden="true">
            <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.9L2 22l5.25-1.5A9.9 9.9 0 1 0 12.04 2Zm5.8 14.1c-.25.7-1.45 1.35-2 1.4-.52.05-1 .25-3.4-.7-2.9-1.15-4.75-4.1-4.9-4.3-.15-.2-1.2-1.6-1.2-3s.75-2.1 1-2.4c.27-.3.58-.37.78-.37h.55c.18 0 .42-.07.65.5.25.6.85 2.05.92 2.2.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.17-.32.38-.45.5-.15.15-.3.3-.13.6.17.3.78 1.28 1.67 2.07 1.15 1.03 2.1 1.35 2.4 1.5.3.15.47.12.65-.07.17-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.7.8 2 .95.3.15.5.22.57.35.08.12.08.72-.17 1.42Z" />
          </svg>
          <span>{labels.whatsapp}</span>
        </a>
        <button
          type="button"
          onClick={copy}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-blob px-4 py-2.5 text-sm font-extrabold text-navy transition hover:-translate-y-0.5 active:scale-95 sm:flex-none"
        >
          <span aria-hidden="true">{copied ? '✔' : '🔗'}</span>
          <span aria-live="polite">{copied ? labels.copied : labels.copy}</span>
        </button>
        {canShare ? (
          <button
            type="button"
            onClick={share}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-blob px-4 py-2.5 text-sm font-extrabold text-navy transition hover:-translate-y-0.5 active:scale-95"
          >
            <span aria-hidden="true">↗</span>
            {labels.more}
          </button>
        ) : null}
      </div>
    </div>
  );
}
