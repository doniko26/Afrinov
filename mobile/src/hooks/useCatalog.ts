import { useQuery } from '@tanstack/react-query';
import { Catalog } from '@/api/endpoints';
import type { CategoryNode } from '@/api/types';
import { usePrefs } from '@/store/prefs';

const DAY = 24 * 3600 * 1000;

export function useCategories() {
  const lang = usePrefs((s) => s.lang);
  return useQuery({ queryKey: ['categories', lang], queryFn: Catalog.categories, staleTime: 10 * 60_000 });
}

export function useCountries() {
  const lang = usePrefs((s) => s.lang);
  return useQuery({ queryKey: ['countries', lang], queryFn: Catalog.countries, staleTime: DAY });
}

export function useCities(countryCode?: string | null) {
  return useQuery({
    queryKey: ['cities', countryCode],
    queryFn: () => Catalog.cities(countryCode!),
    enabled: Boolean(countryCode),
    staleTime: DAY,
  });
}

export function useCurrencies() {
  const lang = usePrefs((s) => s.lang);
  return useQuery({ queryKey: ['currencies', lang], queryFn: Catalog.currencies, staleTime: DAY });
}

export function usePublicSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: Catalog.settings, staleTime: 30 * 60_000 });
}

/** Recherche à plat dans l'arbre des catégories. */
export function findCategory(tree: CategoryNode[] | undefined, idOrSlug?: string | null): CategoryNode | undefined {
  if (!tree || !idOrSlug) return undefined;
  for (const node of tree) {
    if (node.id === idOrSlug || node.slug === idOrSlug) return node;
    const found = findCategory(node.children, idOrSlug);
    if (found) return found;
  }
  return undefined;
}

export function parentOf(tree: CategoryNode[] | undefined, node?: CategoryNode): CategoryNode | undefined {
  if (!node?.parentId) return undefined;
  return findCategory(tree, node.parentId);
}

/** Pays où l'on peut résider (inclut les pays « diaspora » ouverts : France, États-Unis…). */
export function useResidenceCountries() {
  const lang = usePrefs((s) => s.lang);
  return useQuery({ queryKey: ['countries', 'residence', lang], queryFn: Catalog.residenceCountries, staleTime: DAY });
}
