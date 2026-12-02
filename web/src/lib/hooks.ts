'use client';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, errorText } from './api';
import { toast } from './store';
import { useT } from '@/i18n';
import type { TKey } from '@/i18n';

export function useDebounced<T>(value: T, delay = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return v;
}

interface ActionOptions {
  /** Requêtes à invalider après succès (préfixes de clés) */
  invalidate?: QueryKey[];
  success?: TKey;
}

/** Mutation d'écriture : appelle l'API, affiche un toast et rafraîchit les listes. */
export function useAction<V = void>(request: (v: V) => { path: string; method?: 'POST' | 'PATCH' | 'PUT' | 'DELETE'; body?: unknown }, opts: ActionOptions = {}) {
  const qc = useQueryClient();
  const { t } = useT();
  return useMutation({
    mutationFn: (v: V) => {
      const r = request(v);
      return api<unknown>(r.path, { method: r.method ?? 'POST', body: r.body });
    },
    onSuccess: () => {
      toast.success(t(opts.success ?? 'common.done'));
      for (const key of opts.invalidate ?? []) qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => {
      toast.error(errorText(e, t('common.error')));
    },
  });
}
