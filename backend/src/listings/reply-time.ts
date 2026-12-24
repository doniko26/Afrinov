import type { PrismaService } from '../prisma/prisma.service';

const HOUR = 3_600_000;
/** Sans réponse au-delà de 48 h : compte comme 72 h, sinon ne répondre qu'aux messages faciles donnerait une note flatteuse. */
const SILENT_AFTER = 48;
const SILENT_VALUE = 72;
/** En dessous, on n'affiche rien : deux échanges ne disent pas comment un vendeur répond. */
const MIN_SAMPLES = 3;

export interface ReplyThread {
  buyerId: string;
  messages: { senderId: string; createdAt: Date }[];
}

/** Délai de la première réponse du vendeur dans une discussion ouverte par un acheteur (`null` = trop récent pour juger). */
export function threadDelay(t: ReplyThread, sellerId: string, now = Date.now()): number | null {
  const first = t.messages.find((m) => m.senderId === t.buyerId);
  if (!first) return null;
  const answer = t.messages.find((m) => m.senderId === sellerId && m.createdAt > first.createdAt);
  if (answer) return (answer.createdAt.getTime() - first.createdAt.getTime()) / HOUR;
  return now - first.createdAt.getTime() > SILENT_AFTER * HOUR ? SILENT_VALUE : null;
}

/** Délai habituel (médiane, en heures entières, au moins 1). */
export function typicalHours(samples: number[]): number | null {
  if (samples.length < MIN_SAMPLES) return null;
  const s = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
  return Math.max(1, Math.ceil(median));
}

const cache = new Map<string, { at: number; value: number | null }>();

/** Sur les 90 derniers jours : premières réponses aux messages et aux demandes d'achat. Gardé 10 minutes en mémoire. */
export async function sellerReplyHours(prisma: PrismaService, sellerId: string): Promise<number | null> {
  const hit = cache.get(sellerId);
  if (hit && Date.now() - hit.at < 600_000) return hit.value;
  let value: number | null = null;
  try {
    const since = new Date(Date.now() - 90 * 24 * HOUR);
    const [threads, orders] = await Promise.all([
      prisma.conversation.findMany({
        where: { sellerId, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 30,
        select: { buyerId: true, messages: { orderBy: { createdAt: 'asc' }, take: 20, select: { senderId: true, createdAt: true } } },
      }),
      prisma.order.findMany({
        where: { sellerId, createdAt: { gte: since }, acceptedAt: { not: null } },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { createdAt: true, acceptedAt: true },
      }),
    ]);
    const samples = [
      ...threads.map((t) => threadDelay(t, sellerId)).filter((h): h is number => h !== null),
      ...orders.map((o) => (o.acceptedAt!.getTime() - o.createdAt.getTime()) / HOUR),
    ];
    value = typicalHours(samples);
  } catch {
    value = null; // une statistique ne doit jamais empêcher d'afficher l'annonce
  }
  if (cache.size > 2000) cache.clear();
  cache.set(sellerId, { at: Date.now(), value });
  return value;
}
