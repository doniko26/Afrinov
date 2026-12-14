import { storage } from '@/store/storage';

const KEY = 'afrinov.stayed';

/** « Non, je n'ai pas changé de pays » : mémorisé sur ce téléphone pour ne pas reposer la question à chaque connexion. */
export async function hasStayed(userId: string, country: string): Promise<boolean> {
  const saved = await storage.getJSON<Record<string, string>>(KEY);
  return saved?.[userId] === country;
}

export async function rememberStayed(userId: string, country: string): Promise<void> {
  const saved = (await storage.getJSON<Record<string, string>>(KEY)) ?? {};
  await storage.setJSON(KEY, { ...saved, [userId]: country });
}
