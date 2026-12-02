import { Prisma } from '@prisma/client';

export function toNumber(value: Prisma.Decimal | number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return Number(value);
}

export function money(amount: Prisma.Decimal | number | null | undefined, currency: string) {
  const n = toNumber(amount ?? null);
  return n === null ? null : { amount: n, currency };
}
