import { Injectable } from '@nestjs/common';
import { Prisma, ProProfileStatus, TradeCategory } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { localize, slugify } from '../common/utils/text.util';
import type { AuthUser, Lang } from '../common/types';
import { CreateTradeDto, I18nListDto, UpdateTradeDto } from './dto/pros.dto';

const LANGS: Lang[] = ['fr', 'en', 'pt'];

/** Liste localisée { fr: [], en: [], pt: [] } → tableau dans la langue demandée (repli français). */
export function localizedList(value: unknown, lang: Lang): string[] {
  const o = (value ?? {}) as Partial<Record<Lang, unknown>>;
  const pick = (l: Lang) => (Array.isArray(o[l]) ? (o[l] as unknown[]).filter((x): x is string => typeof x === 'string') : []);
  const own = pick(lang);
  return own.length ? own : pick('fr');
}

function cleanLists(l?: I18nListDto): Prisma.InputJsonValue {
  const out: Record<string, string[]> = {};
  for (const lang of LANGS) {
    const arr = (l?.[lang] ?? []).map((s) => s.trim()).filter(Boolean);
    out[lang] = [...new Set(arr)].slice(0, 40);
  }
  return out;
}

/** Catalogue des métiers : groupes (Bâtiment, Auto…) et métiers. Géré depuis l'administration. */
@Injectable()
export class TradesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------- public
  /** Arbre groupes → métiers avec le nombre de fiches publiées (par pays / ville si fournis). */
  async tree(lang: Lang, countryCode?: string, cityId?: string) {
    const [rows, counts] = await Promise.all([
      this.prisma.tradeCategory.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.proProfile.groupBy({
        by: ['primaryTradeId'],
        where: {
          status: ProProfileStatus.PUBLISHED,
          user: { status: 'ACTIVE' },
          ...(countryCode ? { countryCode: countryCode.toUpperCase() } : {}),
          ...(cityId ? { cityId } : {}),
        },
        _count: { _all: true },
      }),
    ]);
    const countBy = new Map(counts.map((c) => [c.primaryTradeId, c._count._all]));
    const present = (t: TradeCategory) => ({
      id: t.id,
      key: t.key,
      name: localize(t.name, lang),
      icon: t.icon,
      count: countBy.get(t.id) ?? 0,
      suggestedSkills: localizedList(t.suggestedSkills, lang),
      suggestedServices: localizedList(t.suggestedServices, lang),
    });
    const groups = rows.filter((r) => !r.parentId);
    const tree = groups.map((g) => {
      const trades = rows.filter((r) => r.parentId === g.id).map(present);
      return { id: g.id, key: g.key, name: localize(g.name, lang), icon: g.icon, count: trades.reduce((n, t) => n + t.count, 0), trades };
    });
    // métiers sans groupe (cas d'un groupe désactivé) : regroupés à part pour ne rien perdre
    const orphan = rows.filter((r) => r.parentId && !groups.some((g) => g.id === r.parentId));
    if (orphan.length) tree.push({ id: 'other', key: 'other', name: '', icon: 'dots-horizontal', count: 0, trades: orphan.map(present) });
    return tree.filter((g) => g.trades.length > 0);
  }

  /** Identifiants d'un métier ou de tous les métiers d'un groupe. */
  async expand(idOrKey: { id?: string; key?: string }): Promise<string[]> {
    const t = await this.prisma.tradeCategory.findFirst({
      where: idOrKey.id ? { id: idOrKey.id } : { key: idOrKey.key },
      select: { id: true, parentId: true },
    });
    if (!t) return [];
    if (t.parentId) return [t.id];
    const kids = await this.prisma.tradeCategory.findMany({ where: { parentId: t.id, isActive: true }, select: { id: true } });
    return kids.length ? kids.map((k) => k.id) : [t.id];
  }

  async getActive(id: string) {
    const t = await this.prisma.tradeCategory.findUnique({ where: { id } });
    if (!t || !t.isActive) throw E.badRequest('errors.pros.tradeInvalid');
    if (!t.parentId) throw E.badRequest('errors.pros.tradeIsGroup'); // un groupe n'est pas un métier
    return t;
  }

  // ---------------------------------------------------------------- admin
  async adminList() {
    const [rows, profiles, requests] = await Promise.all([
      this.prisma.tradeCategory.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
      this.prisma.proProfile.groupBy({ by: ['primaryTradeId'], _count: { _all: true } }),
      this.prisma.proRequest.groupBy({ by: ['tradeId'], _count: { _all: true } }),
    ]);
    const p = new Map(profiles.map((x) => [x.primaryTradeId, x._count._all]));
    const r = new Map(requests.map((x) => [x.tradeId, x._count._all]));
    return rows.map((t) => ({ ...t, profileCount: p.get(t.id) ?? 0, requestCount: r.get(t.id) ?? 0 }));
  }

  async create(actor: AuthUser, dto: CreateTradeDto) {
    const key = slugify(dto.key).replace(/-/g, '_');
    if (!key) throw E.badRequest('errors.common.validation');
    if (await this.prisma.tradeCategory.findUnique({ where: { key } })) throw E.conflict('errors.pros.tradeKeyTaken');
    if (dto.parentId) await this.assertGroup(dto.parentId);
    const t = await this.prisma.tradeCategory.create({
      data: {
        key,
        parentId: dto.parentId ?? null,
        name: { fr: dto.name.fr, en: dto.name.en ?? dto.name.fr, pt: dto.name.pt ?? dto.name.fr },
        icon: dto.icon ?? 'hammer-wrench',
        suggestedSkills: cleanLists(dto.suggestedSkills),
        suggestedServices: cleanLists(dto.suggestedServices),
        sortOrder: dto.sortOrder ?? 0,
        isActive: dto.isActive ?? true,
      },
    });
    await this.audit.log({ actorId: actor.id, action: 'trade.create', entityType: 'TradeCategory', entityId: t.id, metadata: { key } });
    return t;
  }

  async update(actor: AuthUser, id: string, dto: UpdateTradeDto) {
    const current = await this.prisma.tradeCategory.findUnique({ where: { id } });
    if (!current) throw E.notFound('errors.pros.tradeNotFound');
    if (dto.parentId !== undefined) {
      if (dto.parentId === id) throw E.badRequest('errors.common.validation');
      await this.assertGroup(dto.parentId);
    }
    const data: Prisma.TradeCategoryUncheckedUpdateInput = {};
    if (dto.parentId !== undefined) data.parentId = dto.parentId;
    if (dto.name) data.name = { fr: dto.name.fr, en: dto.name.en ?? dto.name.fr, pt: dto.name.pt ?? dto.name.fr };
    if (dto.icon !== undefined) data.icon = dto.icon;
    if (dto.suggestedSkills) data.suggestedSkills = cleanLists(dto.suggestedSkills);
    if (dto.suggestedServices) data.suggestedServices = cleanLists(dto.suggestedServices);
    if (dto.sortOrder !== undefined) data.sortOrder = dto.sortOrder;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    const t = await this.prisma.tradeCategory.update({ where: { id }, data });
    await this.audit.log({ actorId: actor.id, action: 'trade.update', entityType: 'TradeCategory', entityId: id });
    return t;
  }

  async remove(actor: AuthUser, id: string) {
    const [kids, profiles, requests] = await Promise.all([
      this.prisma.tradeCategory.count({ where: { parentId: id } }),
      this.prisma.proProfile.count({ where: { OR: [{ primaryTradeId: id }, { extraTradeIds: { has: id } }] } }),
      this.prisma.proRequest.count({ where: { tradeId: id } }),
    ]);
    if (kids || profiles || requests) throw E.conflict('errors.pros.tradeInUse');
    await this.prisma.tradeCategory.delete({ where: { id } });
    await this.audit.log({ actorId: actor.id, action: 'trade.delete', entityType: 'TradeCategory', entityId: id });
    return { deleted: true };
  }

  private async assertGroup(id: string): Promise<void> {
    const g = await this.prisma.tradeCategory.findUnique({ where: { id }, select: { parentId: true } });
    if (!g || g.parentId) throw E.badRequest('errors.pros.tradeNotFound'); // le parent doit être un groupe
  }
}
