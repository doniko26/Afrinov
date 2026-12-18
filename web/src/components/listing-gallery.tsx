'use client';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { createPortal } from 'react-dom';

export interface GalleryImage {
  id: string;
  url: string;
  thumbUrl: string;
}
export interface GalleryLabels {
  zoom: string;
  close: string;
  prev: string;
  next: string;
}

const round = 'grid size-10 place-items-center rounded-full bg-white/90 text-navy shadow-card transition hover:bg-white active:scale-90';

/**
 * Galerie photo d'une annonce publique :
 * - la photo s'affiche en entier (jamais rognée), sur un fond flouté tiré de la photo elle-même, en pleine définition ;
 * - miniatures cliquables, flèches, balayage du doigt sur mobile ;
 * - un appui sur la photo l'ouvre en plein écran (flèches, clavier, balayage, Échap pour fermer).
 */
export function ListingGallery({ images, title, soldLabel, labels }: { images: GalleryImage[]; title: string; soldLabel?: string | null; labels: GalleryLabels }) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const touchX = useRef<number | null>(null);
  const count = images.length;

  const go = useCallback((delta: number) => setIndex((v) => (count ? (v + delta + count) % count : 0)), [count]);

  // clavier + blocage du défilement de la page pendant le plein écran
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, go]);

  // charge d'avance la photo suivante et la précédente : le passage de l'une à l'autre est instantané
  useEffect(() => {
    if (count < 2) return;
    for (const d of [1, -1]) {
      const img = new Image();
      img.src = images[(index + d + count) % count]!.url;
    }
  }, [index, count, images]);

  if (!count) return <div className="aspect-[4/3] rounded-card bg-blob shadow-card" />;
  const current = images[Math.min(index, count - 1)]!;

  const onTouchStart = (e: TouchEvent) => {
    touchX.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const start = touchX.current;
    touchX.current = null;
    const end = e.changedTouches[0]?.clientX;
    if (start == null || end == null || count < 2) return;
    if (Math.abs(end - start) > 45) go(end < start ? 1 : -1);
  };

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] overflow-hidden rounded-card bg-navy/5 shadow-card" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {/* fond : la même photo, agrandie et floutée, pour remplir le cadre sans la déformer */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={current.thumbUrl || current.url} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-70 blur-2xl" />
        <button type="button" onClick={() => setOpen(true)} aria-label={labels.zoom} className="group absolute inset-0 cursor-zoom-in">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={current.id}
            src={current.url}
            alt={title}
            decoding="async"
            fetchPriority={index === 0 ? 'high' : undefined}
            className="relative h-full w-full object-contain"
            style={{ animation: 'pop .25s ease both' }}
          />
          <span className="absolute bottom-3 right-3 grid size-9 place-items-center rounded-full bg-black/45 text-white opacity-90 backdrop-blur transition group-hover:bg-black/60">
            <Expand className="size-4" />
          </span>
        </button>
        {count > 1 ? (
          <>
            <button type="button" onClick={() => go(-1)} aria-label={labels.prev} className={`${round} absolute left-3 top-1/2 -translate-y-1/2`}>
              <ChevronLeft className="size-5" />
            </button>
            <button type="button" onClick={() => go(1)} aria-label={labels.next} className={`${round} absolute right-3 top-1/2 -translate-y-1/2`}>
              <ChevronRight className="size-5" />
            </button>
            <span className="absolute left-3 top-3 rounded-full bg-black/50 px-2.5 py-1 text-xs font-extrabold text-white backdrop-blur">
              {index + 1} / {count}
            </span>
          </>
        ) : null}
        {soldLabel ? <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/45 text-lg font-extrabold text-white">{soldLabel}</div> : null}
      </div>

      {count > 1 ? (
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5">
          {images.slice(0, 10).map((im, i) => (
            <li key={im.id}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`${title} ${i + 1}`}
                aria-current={i === index}
                className={`block w-full overflow-hidden rounded-xl bg-blob shadow-card ring-2 transition ${i === index ? 'ring-orange' : 'ring-transparent opacity-80 hover:opacity-100'}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={im.thumbUrl || im.url} alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {/* le plein écran est rendu à la racine de la page : sinon les animations des blocs parents le coincent dans leur cadre */}
      {open && typeof document !== 'undefined' ? createPortal(
        <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center bg-black/92" onClick={() => setOpen(false)} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={current.url} alt={title} decoding="async" className="max-h-dvh max-w-full select-none object-contain" onClick={(e) => e.stopPropagation()} />
          <button type="button" onClick={() => setOpen(false)} aria-label={labels.close} className={`${round} absolute right-4 top-[max(1rem,env(safe-area-inset-top))]`}>
            <X className="size-5" />
          </button>
          {count > 1 ? (
            <>
              <button type="button" onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label={labels.prev} className={`${round} absolute left-3 top-1/2 -translate-y-1/2`}>
                <ChevronLeft className="size-5" />
              </button>
              <button type="button" onClick={(e) => { e.stopPropagation(); go(1); }} aria-label={labels.next} className={`${round} absolute right-3 top-1/2 -translate-y-1/2`}>
                <ChevronRight className="size-5" />
              </button>
              <span className="absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 rounded-full bg-white/15 px-3 py-1 text-xs font-extrabold text-white backdrop-blur">
                {index + 1} / {count}
              </span>
            </>
          ) : null}
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
