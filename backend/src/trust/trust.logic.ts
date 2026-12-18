/**
 * Score de confiance d'un vendeur (0–100), calculé uniquement à partir de données déjà connues :
 * vérifications, avis, ancienneté, activité récente. Pas d'accès base : fonction pure, testable.
 */
export type TrustSignal = 'identity' | 'phone' | 'email' | 'shop' | 'rating' | 'seniority' | 'active';
export type TrustLevel = 'NEW' | 'GROWING' | 'TRUSTED' | 'EXCELLENT';

export interface TrustInput {
  identityVerified: boolean;
  phoneVerified: boolean;
  emailVerified: boolean;
  proShopVerified: boolean;
  ratingAvg: number;
  ratingCount: number;
  createdAt: Date;
  lastSeenAt?: Date | null;
}

export interface Trust {
  score: number;
  level: TrustLevel;
  /** critères remplis */
  signals: TrustSignal[];
  /** critères que le vendeur peut encore remplir pour monter (identité, téléphone, e-mail) */
  todo: TrustSignal[];
}

const DAY = 86_400_000;

export const TRUST_POINTS = { identity: 30, phone: 15, email: 5, shop: 10, rating: 20, seniority: 15, active: 5 } as const;

export function trustLevel(score: number): TrustLevel {
  if (score >= 75) return 'EXCELLENT';
  if (score >= 50) return 'TRUSTED';
  if (score >= 25) return 'GROWING';
  return 'NEW';
}

export function computeTrust(u: TrustInput, now: Date = new Date()): Trust {
  const signals: TrustSignal[] = [];
  let score = 0;
  const earn = (s: TrustSignal, pts: number) => {
    score += pts;
    if (pts > 0) signals.push(s);
  };

  if (u.identityVerified) earn('identity', TRUST_POINTS.identity);
  if (u.phoneVerified) earn('phone', TRUST_POINTS.phone);
  if (u.emailVerified) earn('email', TRUST_POINTS.email);
  if (u.proShopVerified) earn('shop', TRUST_POINTS.shop);

  // avis : la note compte d'autant plus qu'il y a d'avis (5 avis = poids plein) ; une mauvaise note retire des points
  if (u.ratingCount > 0) {
    const quality = Math.max(-1, Math.min(1, (u.ratingAvg - 3) / 2));
    const weight = Math.min(1, u.ratingCount / 5);
    const pts = Math.round(quality * weight * TRUST_POINTS.rating);
    if (pts > 0) earn('rating', pts);
    else score += pts;
  }

  const ageDays = Math.max(0, (now.getTime() - u.createdAt.getTime()) / DAY);
  const seniority = Math.min(TRUST_POINTS.seniority, Math.floor(ageDays / 12));
  if (seniority > 0) earn('seniority', seniority);

  if (u.lastSeenAt && now.getTime() - u.lastSeenAt.getTime() <= 14 * DAY) earn('active', TRUST_POINTS.active);

  score = Math.max(0, Math.min(100, Math.round(score)));
  const todo = (['identity', 'phone', 'email'] as const).filter((s) => !signals.includes(s));
  return { score, level: trustLevel(score), signals, todo };
}
