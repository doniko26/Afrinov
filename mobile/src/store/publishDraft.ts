import { create } from 'zustand';
import type { City, Country, ItemCondition, ListingType, PriceUnit } from '@/api/types';

/** Brouillon de l'assistant de publication : conservé en mémoire tant que l'app est ouverte. */
export interface PublishDraft {
  step: number;
  categoryId: string | null;
  type: ListingType | null;
  title: string;
  description: string;
  condition: ItemCondition | undefined;
  attrs: Record<string, unknown>;
  price: string;
  currency: string | null;
  unit: PriceUnit;
  negotiable: boolean;
  quantity: string;
  country: Country | null;
  city: City | null;
  neighborhood: string;
  landmark: string;
  coords: { lat: number; lng: number } | null;
  showPhone: boolean;
  contactPhone: string;
  allowMessages: boolean;
  delivery: boolean;
  photos: { key: string; uri: string; file?: unknown; uploadedId?: string; roomLabel: string | null }[];
  /** annonce déjà créée en brouillon côté serveur (évite un doublon si l'envoi des photos est repris) */
  createdId: string | null;
  createdCategoryId: string | null;
}

interface State {
  draft: PublishDraft | null;
  save: (d: PublishDraft) => void;
  clear: () => void;
}

export const usePublishDraft = create<State>((set) => ({
  draft: null,
  save: (draft) => set({ draft }),
  clear: () => set({ draft: null }),
}));
