import type { Request } from 'express';
import type { AccountType, UserStatus } from '@prisma/client';

export type Lang = 'fr' | 'en' | 'pt';
export const SUPPORTED_LANGS: Lang[] = ['fr', 'en', 'pt'];

export interface AuthUser {
  id: string;
  email: string;
  sessionFamily?: string;
  accountType: AccountType;
  status: UserStatus;
  emailVerified: boolean;
  roles: string[];
  permissions: string[];
}

export interface AppRequest extends Request {
  user?: AuthUser;
}

export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}
