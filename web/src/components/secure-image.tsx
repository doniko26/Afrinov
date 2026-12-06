'use client';
import { ImageOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Skeleton } from '@/components/ui';
import { useT } from '@/i18n';
import { fetchBlobUrl } from '@/lib/api';

/** Les pièces sont protégées : on les télécharge avec le jeton puis on les affiche. */
export function SecureImage({ path, label, present }: { path: string; label: string; present: boolean }) {
  const { t } = useT();
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(!present);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!present) return;
    let url: string | null = null;
    let alive = true;
    fetchBlobUrl(path)
      .then((u) => {
        url = u;
        if (alive) setSrc(u);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, present]);

  return (
    <div>
      <div className="mb-1.5 text-xs font-extrabold uppercase tracking-wide text-ink-soft">{label}</div>
      <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl bg-blob">
        {failed ? (
          <div className="flex flex-col items-center gap-1 text-xs font-semibold text-muted">
            <ImageOff className="size-6" />
            {present ? t('identity.loadError') : t('identity.noFile')}
          </div>
        ) : src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={label} onClick={() => setZoom(true)} className="size-full cursor-zoom-in object-cover transition hover:scale-105" />
        ) : (
          <Skeleton className="size-full rounded-none" />
        )}
      </div>
      {/* rendu dans <body> : l'agrandissement reste plein écran même ouvert depuis un tiroir */}
      {zoom && src
        ? createPortal(
            <div className="fixed inset-0 z-[70] flex cursor-zoom-out items-center justify-center bg-black/80 p-4" onClick={() => setZoom(false)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={label} className="max-h-full max-w-full rounded-2xl object-contain" />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
