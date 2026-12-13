import { usePublicSettings } from './useCatalog';

/** Limites de l'annuaire des artisans, pilotées depuis les réglages admin (rien en dur). */
export function useProLimits() {
  const s = usePublicSettings().data;
  const num = (k: string, d: number) => {
    const v = Number(s?.[k]);
    return Number.isFinite(v) && v > 0 ? v : d;
  };
  return {
    enabled: s?.['pros.enabled'] !== false,
    maxBatch: num('pros.maxBatchSize', 5),
    maxTargets: num('pros.maxTargetsPerRequest', 10),
    maxPhotos: num('pros.maxPhotos', 10),
    maxExperiences: num('pros.maxExperiences', 12),
    expiryHours: num('pros.requestExpiryHours', 72),
  };
}
