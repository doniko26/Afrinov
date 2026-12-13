import { create } from 'zustand';
import type { ProCard } from '@/api/types';

/** Artisans cochés dans l'annuaire : la sélection suit le client d'un écran à l'autre jusqu'à l'envoi de la demande. */
interface ProSelectionState {
  ids: string[];
  cards: Record<string, ProCard>;
  toggle: (card: ProCard, max: number) => 'added' | 'removed' | 'full';
  remove: (id: string) => void;
  clear: () => void;
}

export const useProSelection = create<ProSelectionState>((set, get) => ({
  ids: [],
  cards: {},
  toggle(card, max) {
    const { ids, cards } = get();
    if (ids.includes(card.id)) {
      const { [card.id]: _drop, ...rest } = cards;
      set({ ids: ids.filter((i) => i !== card.id), cards: rest });
      return 'removed';
    }
    if (ids.length >= max) return 'full';
    set({ ids: [...ids, card.id], cards: { ...cards, [card.id]: card } });
    return 'added';
  },
  remove(id) {
    const { ids, cards } = get();
    const { [id]: _drop, ...rest } = cards;
    set({ ids: ids.filter((i) => i !== id), cards: rest });
  },
  clear: () => set({ ids: [], cards: {} }),
}));
