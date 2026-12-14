import { Injectable } from '@nestjs/common';
import { EscrowMode, PackStatus, PayoutMethod, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { toNumber } from '../common/utils/decimal.util';
import { localize } from '../common/utils/text.util';
import type { AuthUser, Lang } from '../common/types';
import { COMPLIANCE_LABELS, type Tri } from './packs.defaults';
import { PAY_CHANNELS, parseCompliance, parseStringList, pendingCompliance, type ComplianceItem, type PayChannel } from './pack.logic';
import { PackStatusDto, UpdatePackDto } from './packs.dto';

export type PackScope = 'listing' | 'residence' | 'payFrom' | 'payTo';

/** Vue normalisée d'un pack (nombres, listes typées). `implicit` = aucun pack en base : comportement historique. */
export interface PackView {
  countryCode: string;
  implicit: boolean;
  status: PackStatus;
  listingEnabled: boolean;
  residenceEnabled: boolean;
  payFromEnabled: boolean;
  payToEnabled: boolean;
  chargeCurrency: string | null;
  payChannels: PayChannel[];
  provider: string | null;
  payoutMethods: PayoutMethod[];
  escrowMode: EscrowMode;
  minPaymentPivot: number;
  maxPaymentPivot: number;
  kycThresholdPivot: number;
  diasporaFeePct: number;
  fxMarkupPct: number;
  reservationPct: number;
  identityToPublish: boolean | null;
  selfieRequired: boolean | null;
  businessDocsRequired: boolean | null;
  legal: { entity?: string; authority?: string; mediator?: string; addendum?: Partial<Tri> };
  compliance: ComplianceItem[];
  notes: string | null;
  activatedAt: Date | null;
}

const CACHE_MS = 60_000;

@Injectable()
export class PacksService {
  private cache = new Map<string, { at: number; view: PackView }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private implicit(code: string): PackView {
    // Pays sans pack : se comporte comme avant l'arrivée des packs (ouvert, on y publie et on y encaisse).
    return {
      countryCode: code,
      implicit: true,
      status: PackStatus.ACTIVE,
      listingEnabled: true,
      residenceEnabled: true,
      payFromEnabled: false,
      payToEnabled: true,
      chargeCurrency: null,
      payChannels: [],
      provider: null,
      payoutMethods: [],
      escrowMode: EscrowMode.PLATFORM,
      minPaymentPivot: 5,
      maxPaymentPivot: 10000,
      kycThresholdPivot: 300,
      diasporaFeePct: 2.5,
      fxMarkupPct: 1,
      reservationPct: 10,
      identityToPublish: null,
      selfieRequired: null,
      businessDocsRequired: null,
      legal: {},
      compliance: [],
      notes: null,
      activatedAt: null,
    };
  }

  private toView(p: Prisma.CountryPackGetPayload<object>): PackView {
    const legal = (p.legal && typeof p.legal === 'object' && !Array.isArray(p.legal) ? p.legal : {}) as PackView['legal'];
    return {
      countryCode: p.countryCode,
      implicit: false,
      status: p.status,
      listingEnabled: p.listingEnabled,
      residenceEnabled: p.residenceEnabled,
      payFromEnabled: p.payFromEnabled,
      payToEnabled: p.payToEnabled,
      chargeCurrency: p.chargeCurrency,
      payChannels: parseStringList<PayChannel>(p.payChannels, PAY_CHANNELS),
      provider: p.provider,
      payoutMethods: parseStringList<PayoutMethod>(p.payoutMethods, Object.values(PayoutMethod)),
      escrowMode: p.escrowMode,
      minPaymentPivot: toNumber(p.minPaymentPivot)!,
      maxPaymentPivot: toNumber(p.maxPaymentPivot)!,
      kycThresholdPivot: toNumber(p.kycThresholdPivot)!,
      diasporaFeePct: toNumber(p.diasporaFeePct)!,
      fxMarkupPct: toNumber(p.fxMarkupPct)!,
      reservationPct: toNumber(p.reservationPct)!,
      identityToPublish: p.identityToPublish,
      selfieRequired: p.selfieRequired,
      businessDocsRequired: p.businessDocsRequired,
      legal,
      compliance: parseCompliance(p.compliance),
      notes: p.notes,
      activatedAt: p.activatedAt,
    };
  }

  async get(countryCode: string): Promise<PackView> {
    const code = countryCode.toUpperCase();
    const hit = this.cache.get(code);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.view;
    const row = await this.prisma.countryPack.findUnique({ where: { countryCode: code } });
    const view = row ? this.toView(row) : this.implicit(code);
    this.cache.set(code, { at: Date.now(), view });
    return view;
  }

  private invalidate(code?: string): void {
    if (code) this.cache.delete(code);
    else this.cache.clear();
  }

  /** Le pays est-il ouvert pour cet usage ? (un pack brouillon ou suspendu ferme tout.) */
  allows(pack: PackView, scope: PackScope): boolean {
    if (pack.status !== PackStatus.ACTIVE) return false;
    return scope === 'listing' ? pack.listingEnabled : scope === 'residence' ? pack.residenceEnabled : scope === 'payFrom' ? pack.payFromEnabled : pack.payToEnabled;
  }

  async allowedCountryCodes(scope: PackScope): Promise<{ allow: Set<string>; deny: Set<string> }> {
    const rows = await this.prisma.countryPack.findMany();
    const allow = new Set<string>();
    const deny = new Set<string>();
    for (const r of rows) (this.allows(this.toView(r), scope) ? allow : deny).add(r.countryCode);
    return { allow, deny };
  }

  /**
   * Pays auquel un compte est limité : il ne voit que les annonces, les villes et les professionnels de ce pays.
   * null = compte sans pays, ou pays de la diaspora (on n'y publie pas : il faut pouvoir voir les pays d'Afrique).
   */
  async lockedCountry(countryCode?: string | null): Promise<string | null> {
    if (!countryCode) return null;
    return (await this.get(countryCode)).listingEnabled ? countryCode.toUpperCase() : null;
  }

  /** Même règle à partir de l'identifiant du compte. null aussi pour un visiteur. */
  async userLock(userId?: string | null): Promise<string | null> {
    if (!userId) return null;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { countryCode: true } });
    return this.lockedCountry(user?.countryCode);
  }

  /** Refuse une action (publier, contacter, commander…) hors du pays du compte. */
  async assertSameCountry(userId: string, countryCode: string): Promise<void> {
    const locked = await this.userLock(userId);
    if (locked && locked !== countryCode.toUpperCase()) throw E.forbidden('errors.geo.otherCountry');
  }

  async assertListingAllowed(countryCode: string): Promise<void> {
    const pack = await this.get(countryCode);
    if (!this.allows(pack, 'listing')) throw E.forbidden('errors.pack.listingClosed');
  }

  // ---------------------------------------------------------------- public
  /** Informations affichées dans l'application : limites, moyens de paiement, mentions légales du pays. */
  async publicInfo(countryCode: string, lang: Lang) {
    const code = countryCode.toUpperCase();
    const country = await this.prisma.country.findUnique({ where: { code } });
    if (!country) throw E.notFound('errors.geo.countryNotFound');
    const p = await this.get(code);
    return {
      code,
      name: localize(country.name, lang),
      flag: country.flag,
      currencyCode: country.currencyCode,
      status: p.status,
      payFromEnabled: this.allows(p, 'payFrom'),
      payToEnabled: this.allows(p, 'payTo'),
      chargeCurrency: p.chargeCurrency ?? country.currencyCode,
      payChannels: p.payChannels,
      payoutMethods: p.payoutMethods,
      reservationPct: p.reservationPct,
      diasporaFeePct: p.diasporaFeePct,
      legal: {
        entity: p.legal.entity ?? null,
        authority: p.legal.authority ?? null,
        mediator: p.legal.mediator ?? null,
        addendum: p.legal.addendum ? localize(p.legal.addendum, lang) : null,
      },
    };
  }

  /** Pays depuis lesquels on peut payer (pour le choix « Je paie depuis… »). */
  async payFromCountries(lang: Lang) {
    const { allow } = await this.allowedCountryCodes('payFrom');
    if (!allow.size) return [];
    const rows = await this.prisma.country.findMany({ where: { code: { in: [...allow] }, isActive: true }, orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }] });
    return Promise.all(
      rows.map(async (c) => {
        const p = await this.get(c.code);
        return { code: c.code, name: localize(c.name, lang), flag: c.flag, dialCode: c.dialCode, currencyCode: p.chargeCurrency ?? c.currencyCode, payChannels: p.payChannels };
      }),
    );
  }

  // ---------------------------------------------------------------- admin
  async adminList(lang: Lang) {
    const [countries, packs] = await Promise.all([
      this.prisma.country.findMany({ orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }], include: { _count: { select: { listings: true, users: true } } } }),
      this.prisma.countryPack.findMany(),
    ]);
    const byCode = new Map(packs.map((p) => [p.countryCode, this.toView(p)]));
    return countries.map((c) => {
      const pack = byCode.get(c.code) ?? this.implicit(c.code);
      return {
        country: { code: c.code, name: localize(c.name, lang), flag: c.flag, currencyCode: c.currencyCode, dialCode: c.dialCode, isActive: c.isActive, listings: c._count.listings, users: c._count.users },
        pack: { ...pack, pending: pack.implicit ? [] : pendingCompliance(pack.compliance) },
      };
    });
  }

  async adminOne(code: string, lang: Lang) {
    const country = await this.prisma.country.findUnique({ where: { code: code.toUpperCase() } });
    if (!country) throw E.notFound('errors.geo.countryNotFound');
    const pack = await this.getFresh(country.code);
    return {
      country: { code: country.code, name: localize(country.name, lang), flag: country.flag, currencyCode: country.currencyCode, dialCode: country.dialCode },
      pack: { ...pack, pending: pack.implicit ? [] : pendingCompliance(pack.compliance) },
      complianceLabels: Object.fromEntries(Object.entries(COMPLIANCE_LABELS).map(([k, v]) => [k, localize(v, lang)])),
    };
  }

  private async getFresh(code: string): Promise<PackView> {
    this.invalidate(code);
    return this.get(code);
  }

  async adminUpdate(actor: AuthUser, code: string, dto: UpdatePackDto) {
    const cc = code.toUpperCase();
    const country = await this.prisma.country.findUnique({ where: { code: cc } });
    if (!country) throw E.notFound('errors.geo.countryNotFound');
    if (dto.minPaymentPivot !== undefined && dto.maxPaymentPivot !== undefined && dto.minPaymentPivot > dto.maxPaymentPivot) throw E.badRequest('errors.common.validation', undefined, ['minPaymentPivot']);
    const data: Prisma.CountryPackUncheckedUpdateInput = {};
    const set = <K extends keyof UpdatePackDto>(k: K, map?: (v: NonNullable<UpdatePackDto[K]>) => unknown) => {
      const v = dto[k];
      if (v !== undefined) (data as Record<string, unknown>)[k] = v === null ? null : map ? map(v as NonNullable<UpdatePackDto[K]>) : v;
    };
    set('listingEnabled');
    set('residenceEnabled');
    set('payFromEnabled');
    set('payToEnabled');
    set('chargeCurrency', (v) => String(v).toUpperCase());
    set('payChannels', (v) => parseStringList<PayChannel>(v, PAY_CHANNELS));
    set('provider');
    set('payoutMethods', (v) => parseStringList<PayoutMethod>(v, Object.values(PayoutMethod)));
    set('escrowMode');
    set('minPaymentPivot');
    set('maxPaymentPivot');
    set('kycThresholdPivot');
    set('diasporaFeePct');
    set('fxMarkupPct');
    set('reservationPct');
    set('identityToPublish');
    set('selfieRequired');
    set('businessDocsRequired');
    set('legal', (v) => v as Prisma.InputJsonValue);
    set('compliance', (v) => parseCompliance(v) as unknown as Prisma.InputJsonValue);
    set('notes');
    await this.prisma.countryPack.upsert({
      where: { countryCode: cc },
      create: { ...(data as Prisma.CountryPackUncheckedCreateInput), countryCode: cc, status: PackStatus.DRAFT },
      update: data,
    });
    this.invalidate(cc);
    await this.audit.log({ actorId: actor.id, action: 'pack.update', entityType: 'CountryPack', entityId: cc, metadata: { fields: Object.keys(data) } });
    return this.adminOne(cc, 'fr');
  }

  /** Ouvre / suspend un pays. L'ouverture exige les points de conformité validés ou assumés (traçabilité). */
  async adminSetStatus(actor: AuthUser, code: string, dto: PackStatusDto) {
    const cc = code.toUpperCase();
    const pack = await this.getFresh(cc);
    if (dto.status === PackStatus.ACTIVE) {
      const pending = pendingCompliance(pack.compliance);
      if (pending.length && !dto.acknowledge) throw E.badRequest('errors.pack.complianceIncomplete', { items: pending.join(', ') }, pending);
      if (pack.payFromEnabled && !pack.chargeCurrency) throw E.badRequest('errors.pack.currencyRequired');
      if (pack.payFromEnabled && !pack.payChannels.length) throw E.badRequest('errors.pack.channelsRequired');
    }
    const country = await this.prisma.country.findUnique({ where: { code: cc } });
    if (!country) throw E.notFound('errors.geo.countryNotFound');
    await this.prisma.countryPack.upsert({
      where: { countryCode: cc },
      create: { countryCode: cc, status: dto.status, activatedAt: dto.status === PackStatus.ACTIVE ? new Date() : null },
      update: { status: dto.status, ...(dto.status === PackStatus.ACTIVE && !pack.activatedAt ? { activatedAt: new Date() } : {}) },
    });
    this.invalidate(cc);
    await this.audit.log({ actorId: actor.id, action: 'pack.status', entityType: 'CountryPack', entityId: cc, metadata: { status: dto.status, acknowledged: Boolean(dto.acknowledge), pending: pendingCompliance(pack.compliance) } });
    return this.adminOne(cc, 'fr');
  }
}
