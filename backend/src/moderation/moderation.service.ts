import { Injectable } from '@nestjs/common';
import { BannedTerm, BannedTermAction } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { E } from '../common/errors';
import { escapeRegExp } from '../common/utils/text.util';

export interface ModerationResult {
  action: 'NONE' | 'FLAG' | 'REJECT';
  matches: string[];
}

/** Détection anti-arnaque / contenu interdit à partir de la table BannedTerm (gérée par l'admin). */
@Injectable()
export class ModerationService {
  private terms: { term: BannedTerm; re: RegExp }[] = [];
  private loadedAt = 0;

  constructor(private readonly prisma: PrismaService) {}

  private async load(): Promise<void> {
    if (Date.now() - this.loadedAt < 60_000) return;
    const rows = await this.prisma.bannedTerm.findMany({ where: { isActive: true } });
    this.terms = rows.map((term) => ({
      term,
      re: new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(this.normalize(term.term))}($|[^\\p{L}\\p{N}])`, 'iu'),
    }));
    this.loadedAt = Date.now();
  }

  private normalize(s: string): string {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  async check(...texts: (string | null | undefined)[]): Promise<ModerationResult> {
    await this.load();
    const content = this.normalize(texts.filter(Boolean).join(' \n '));
    const matches = this.terms.filter((t) => t.re.test(content));
    if (!matches.length) return { action: 'NONE', matches: [] };
    const reject = matches.some((m) => m.term.action === BannedTermAction.REJECT);
    return { action: reject ? 'REJECT' : 'FLAG', matches: matches.map((m) => m.term.term) };
  }

  // ---------------------------------------------------------------- admin
  list() {
    return this.prisma.bannedTerm.findMany({ orderBy: { term: 'asc' } });
  }

  async upsert(term: string, action: BannedTermAction, isActive = true) {
    const t = term.trim().toLowerCase();
    if (!t) throw E.badRequest('errors.common.validation');
    const row = await this.prisma.bannedTerm.upsert({
      where: { term: t },
      update: { action, isActive },
      create: { term: t, action, isActive },
    });
    this.loadedAt = 0;
    return row;
  }

  async remove(id: string) {
    await this.prisma.bannedTerm.delete({ where: { id } });
    this.loadedAt = 0;
    return { success: true };
  }
}
