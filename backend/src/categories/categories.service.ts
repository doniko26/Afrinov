import { Injectable } from '@nestjs/common';
import { AttributeType, Category, CategoryAttribute, ListingStatus, ListingType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { E } from '../common/errors';
import { localize } from '../common/utils/text.util';
import type { Lang } from '../common/types';
import { CreateCategoryDto, UpdateCategoryDto, UpsertAttributeDto } from './dto/categories.dto';

type CatWithAttrs = Category & { attributes: CategoryAttribute[] };

interface AttrOption {
  value: string;
  label: Record<string, string>;
}

@Injectable()
export class CategoriesService {
  private cache: { all: CatWithAttrs[]; byId: Map<string, CatWithAttrs>; at: number } | null = null;
  private readonly ttlMs = 5 * 60_000;

  constructor(private readonly prisma: PrismaService) {}

  private async load(force = false) {
    if (!force && this.cache && Date.now() - this.cache.at < this.ttlMs) return this.cache;
    const all = await this.prisma.category.findMany({
      include: { attributes: { orderBy: { sortOrder: 'asc' } } },
      orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
    });
    this.cache = { all, byId: new Map(all.map((c) => [c.id, c])), at: Date.now() };
    return this.cache;
  }

  invalidate(): void {
    this.cache = null;
  }

  async getById(id: string): Promise<CatWithAttrs> {
    const { byId } = await this.load();
    const cat = byId.get(id);
    if (!cat) throw E.notFound('errors.category.notFound');
    return cat;
  }

  async getBySlug(slug: string): Promise<CatWithAttrs> {
    const { all } = await this.load();
    const cat = all.find((c) => c.slug === slug);
    if (!cat) throw E.notFound('errors.category.notFound');
    return cat;
  }

  async ancestors(id: string): Promise<CatWithAttrs[]> {
    const { byId } = await this.load();
    const chain: CatWithAttrs[] = [];
    let cur = byId.get(id);
    while (cur) {
      chain.unshift(cur);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return chain;
  }

  /** La catégorie + toutes ses sous-catégories (recherche dans "Véhicules" = voitures + motos + …). */
  async descendantIds(id: string): Promise<string[]> {
    const { all } = await this.load();
    const ids = [id];
    for (let i = 0; i < ids.length; i++) {
      for (const c of all) if (c.parentId === ids[i]) ids.push(c.id);
    }
    return ids;
  }

  /** Attributs propres + hérités des catégories parentes. */
  async attributesFor(id: string): Promise<CategoryAttribute[]> {
    const chain = await this.ancestors(id);
    const map = new Map<string, CategoryAttribute>();
    for (const c of chain) for (const a of c.attributes) map.set(a.key, a);
    return [...map.values()].sort((a, b) => a.sortOrder - b.sortOrder);
  }

  isLeaf(id: string): boolean {
    return !this.cache?.all.some((c) => c.parentId === id && c.isActive);
  }

  localizeAttribute(a: CategoryAttribute, lang: Lang) {
    return {
      key: a.key,
      label: localize(a.label, lang),
      type: a.type,
      unit: a.unit,
      min: a.min,
      max: a.max,
      isRequired: a.isRequired,
      isFilterable: a.isFilterable,
      showOnCard: a.showOnCard,
      options: ((a.options as AttrOption[] | null) ?? []).map((o) => ({ value: o.value, label: localize(o.label, lang) })),
    };
  }

  localizeCategory(c: Category, lang: Lang) {
    return {
      id: c.id,
      parentId: c.parentId,
      slug: c.slug,
      name: localize(c.name, lang),
      description: c.description ? localize(c.description, lang) : null,
      icon: c.icon,
      color: c.color,
      imageUrl: c.imageUrl,
      listingTypes: c.listingTypes,
      minImages: c.minImages,
      priceRequired: c.priceRequired,
    };
  }

  /** Arbre complet localisé (menu "Catégories" comme sur Leboncoin) + nombre d'annonces actives. */
  async tree(lang: Lang, withCounts = true) {
    const { all } = await this.load();
    const active = all.filter((c) => c.isActive);
    const counts = new Map<string, number>();
    if (withCounts) {
      const rows = await this.prisma.listing.groupBy({
        by: ['categoryId'],
        where: { status: ListingStatus.ACTIVE, deletedAt: null },
        _count: { _all: true },
      });
      for (const r of rows) counts.set(r.categoryId, r._count._all);
    }
    type Node = ReturnType<CategoriesService['localizeCategory']> & {
      listingCount: number;
      attributes: ReturnType<CategoriesService['localizeAttribute']>[];
      children: Node[];
    };
    const nodes = new Map<string, Node>();
    for (const c of active) {
      nodes.set(c.id, {
        ...this.localizeCategory(c, lang),
        listingCount: counts.get(c.id) ?? 0,
        attributes: c.attributes.map((a) => this.localizeAttribute(a, lang)),
        children: [],
      });
    }
    const roots: Node[] = [];
    for (const c of active) {
      const node = nodes.get(c.id)!;
      const parent = c.parentId ? nodes.get(c.parentId) : undefined;
      if (parent) parent.children.push(node);
      else if (!c.parentId) roots.push(node);
    }
    const sum = (n: Node): number => {
      n.listingCount += n.children.reduce((acc, ch) => acc + sum(ch), 0);
      return n.listingCount;
    };
    roots.forEach(sum);
    return roots;
  }

  async detail(slug: string, lang: Lang) {
    const cat = await this.getBySlug(slug);
    if (!cat.isActive) throw E.notFound('errors.category.notFound');
    const [chain, attrs] = await Promise.all([this.ancestors(cat.id), this.attributesFor(cat.id)]);
    const { all } = await this.load();
    return {
      ...this.localizeCategory(cat, lang),
      breadcrumb: chain.map((c) => ({ id: c.id, slug: c.slug, name: localize(c.name, lang) })),
      children: all.filter((c) => c.parentId === cat.id && c.isActive).map((c) => this.localizeCategory(c, lang)),
      attributes: attrs.map((a) => this.localizeAttribute(a, lang)),
    };
  }

  /** Vérifie la catégorie et le type d'annonce choisis. */
  async assertPublishable(categoryId: string, type: ListingType): Promise<CatWithAttrs> {
    const cat = await this.getById(categoryId).catch(() => {
      throw E.badRequest('errors.listing.categoryInvalid');
    });
    if (!cat.isActive || !this.isLeaf(cat.id)) throw E.badRequest('errors.listing.categoryInvalid');
    if (!cat.listingTypes.includes(type)) throw E.badRequest('errors.listing.typeNotAllowed');
    return cat;
  }

  /**
   * Valide les attributs dynamiques selon le schéma de la catégorie.
   * Les clés inconnues sont ignorées ; renvoie un objet propre prêt à stocker.
   */
  async validateAttributes(categoryId: string, input: Record<string, unknown> | undefined, lang: Lang, partial = false) {
    const defs = await this.attributesFor(categoryId);
    const out: Record<string, string | number | boolean | string[]> = {};
    const src = input ?? {};
    for (const def of defs) {
      const raw = src[def.key];
      const label = localize(def.label, lang);
      if (raw === undefined || raw === null || raw === '') {
        if (def.isRequired && !partial) throw E.badRequest('errors.listing.attributeRequired', { attr: label });
        continue;
      }
      const invalid = () => E.badRequest('errors.listing.attributeInvalid', { attr: label });
      const options = ((def.options as AttrOption[] | null) ?? []).map((o) => o.value);
      switch (def.type) {
        case AttributeType.NUMBER: {
          // tolère « 2,5 », « 1 000 » ou « 2 mois » envoyés en texte par un ancien client
          const n = typeof raw === 'number' ? raw : Number(String(raw).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.').match(/^-?\d+(?:\.\d+)?/)?.[0] ?? NaN);
          if (!Number.isFinite(n)) throw invalid();
          if (def.min !== null && n < def.min) throw invalid();
          if (def.max !== null && n > def.max) throw invalid();
          out[def.key] = n;
          break;
        }
        case AttributeType.BOOLEAN:
          if (typeof raw === 'boolean') out[def.key] = raw;
          else if (raw === 'true' || raw === 'false') out[def.key] = raw === 'true';
          else throw invalid();
          break;
        case AttributeType.SELECT:
          if (typeof raw !== 'string' || !options.includes(raw)) throw invalid();
          out[def.key] = raw;
          break;
        case AttributeType.MULTI_SELECT: {
          const arr = Array.isArray(raw) ? raw : [raw];
          if (!arr.every((v) => typeof v === 'string' && options.includes(v))) throw invalid();
          out[def.key] = [...new Set(arr as string[])];
          break;
        }
        case AttributeType.DATE: {
          const d = new Date(String(raw));
          if (Number.isNaN(d.getTime())) throw invalid();
          out[def.key] = d.toISOString().slice(0, 10);
          break;
        }
        default: {
          const s = String(raw).trim();
          if (s.length > 200) throw invalid();
          out[def.key] = s;
        }
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- admin
  async adminList() {
    const { all } = await this.load(true);
    const counts = await this.prisma.listing.groupBy({ by: ['categoryId'], _count: { _all: true } });
    return all.map((c) => ({ ...c, listingCount: counts.find((x) => x.categoryId === c.id)?._count._all ?? 0 }));
  }

  async create(dto: CreateCategoryDto) {
    if (dto.parentId) await this.getById(dto.parentId);
    if (await this.prisma.category.findUnique({ where: { slug: dto.slug } })) throw E.conflict('errors.category.slugTaken');
    const row = await this.prisma.category.create({ data: { ...dto } });
    this.invalidate();
    return row;
  }

  async update(id: string, dto: UpdateCategoryDto) {
    await this.getById(id);
    if (dto.parentId) {
      if (dto.parentId === id || (await this.descendantIds(id)).includes(dto.parentId)) throw E.badRequest('errors.listing.categoryInvalid');
    }
    if (dto.slug) {
      const clash = await this.prisma.category.findFirst({ where: { slug: dto.slug, NOT: { id } } });
      if (clash) throw E.conflict('errors.category.slugTaken');
    }
    const row = await this.prisma.category.update({ where: { id }, data: { ...dto } });
    this.invalidate();
    return row;
  }

  async remove(id: string) {
    await this.getById(id);
    const [children, listings] = await Promise.all([
      this.prisma.category.count({ where: { parentId: id } }),
      this.prisma.listing.count({ where: { categoryId: id } }),
    ]);
    if (children) throw E.badRequest('errors.category.hasChildren');
    if (listings) throw E.badRequest('errors.category.hasListings');
    await this.prisma.category.delete({ where: { id } });
    this.invalidate();
    return { success: true };
  }

  async upsertAttribute(categoryId: string, dto: UpsertAttributeDto) {
    await this.getById(categoryId);
    const data = {
      label: dto.label,
      type: dto.type,
      options: (dto.options ?? undefined) as Prisma.InputJsonValue | undefined,
      unit: dto.unit,
      min: dto.min,
      max: dto.max,
      isRequired: dto.isRequired ?? false,
      isFilterable: dto.isFilterable ?? true,
      showOnCard: dto.showOnCard ?? false,
      sortOrder: dto.sortOrder ?? 0,
    };
    const row = await this.prisma.categoryAttribute.upsert({
      where: { categoryId_key: { categoryId, key: dto.key } },
      update: data,
      create: { ...data, categoryId, key: dto.key },
    });
    this.invalidate();
    return row;
  }

  async removeAttribute(categoryId: string, key: string) {
    await this.prisma.categoryAttribute.deleteMany({ where: { categoryId, key } });
    this.invalidate();
    return { success: true };
  }
}
