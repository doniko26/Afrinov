// web/src/components/home/reveal.tsx
//
// [19/12/2026] v1 — Apparition en douceur des blocs de la page d'accueil quand on fait défiler la page.
// Sans JavaScript, ou si la personne a demandé moins de mouvement, tout reste visible tout de suite : la classe « reveal-ready » n'est ajoutée
// que lorsque l'animation peut vraiment se jouer, et les blocs déjà à l'écran n'attendent jamais.
'use client';

import { useEffect } from 'react';

export function RevealRoot() {
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') return;
    const targets = Array.from(document.querySelectorAll<HTMLElement>('.reveal'));
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('in');
          seen.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    document.documentElement.classList.add('reveal-ready');
    targets.forEach((el) => seen.observe(el));
    return () => {
      seen.disconnect();
      document.documentElement.classList.remove('reveal-ready');
    };
  }, []);
  return null;
}
