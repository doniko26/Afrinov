import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { E } from '../common/errors';
import { localize } from '../common/utils/text.util';
import type { Lang } from '../common/types';

interface CurrencyInfo {
  code: string;
  symbol: string;
  decimals: number;
}

/**
 * Multi-devise : tous les taux sont exprimés par rapport à la devise pivot
 * (paramètre currency.pivot). 1 pivot = rate × devise.
 */
@Injectable()
export class CurrenciesService {
  private readonly logger = new Logger(CurrenciesService.name);
  private rates = new Map<string, number>();
  private currencies = new Map<string, CurrencyInfo>();
  private pivot = 'EUR';
  private loadedAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async refresh(): Promise<void> {
    this.pivot = (await this.settings.get<string>('currency.pivot')) ?? 'EUR';
    const [rows, currencies] = await Promise.all([
      this.prisma.exchangeRate.findMany({ where: { baseCode: this.pivot } }),
      this.prisma.currency.findMany({ where: { isActive: true } }),
    ]);
    this.rates = new Map(rows.map((r) => [r.quoteCode, Number(r.rate)]));
    this.rates.set(this.pivot, 1);
    this.currencies = new Map(currencies.map((c) => [c.code, { code: c.code, symbol: c.symbol, decimals: c.decimals }]));
    this.loadedAt = Date.now();
  }

  private async ensure(): Promise<void> {
    if (Date.now() - this.loadedAt > 5 * 60_000 || this.currencies.size === 0) await this.refresh();
  }

  async pivotCode(): Promise<string> {
    await this.ensure();
    return this.pivot;
  }

  async isSupported(code: string): Promise<boolean> {
    await this.ensure();
    return this.currencies.has(code) && this.rates.has(code);
  }

  async assertSupported(code: string): Promise<void> {
    if (!(await this.isSupported(code))) throw E.badRequest('errors.listing.currencyInvalid');
  }

  async toPivot(amount: number, code: string): Promise<number> {
    await this.ensure();
    const rate = this.rates.get(code);
    if (!rate) throw E.badRequest('errors.currency.rateMissing', { code });
    return amount / rate;
  }

  async fromPivot(amountPivot: number, code: string): Promise<number> {
    await this.ensure();
    const rate = this.rates.get(code);
    if (!rate) throw E.badRequest('errors.currency.rateMissing', { code });
    return this.round(amountPivot * rate, code);
  }

  /** Conversion synchrone (après un ensure()) pour les mappers de listes. */
  convertSync(amount: number, from: string, to: string): number | null {
    const rFrom = this.rates.get(from);
    const rTo = this.rates.get(to);
    if (!rFrom || !rTo) return null;
    return this.round((amount / rFrom) * rTo, to);
  }

  async warm(): Promise<void> {
    await this.ensure();
  }

  round(amount: number, code: string): number {
    const d = this.currencies.get(code)?.decimals ?? 0;
    const f = 10 ** d;
    return Math.round(amount * f) / f;
  }

  async list(lang: Lang) {
    await this.ensure();
    const rows = await this.prisma.currency.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } });
    return rows.map((c) => ({
      code: c.code,
      name: localize(c.name, lang),
      symbol: c.symbol,
      decimals: c.decimals,
      rateToPivot: this.rates.get(c.code) ?? null,
    }));
  }

  /** Administration : toutes les devises (actives ou non) avec leurs noms traduits et le dernier taux. */
  async adminList() {
    await this.ensure();
    const rows = await this.prisma.currency.findMany({ orderBy: { code: 'asc' } });
    const latest = await this.prisma.exchangeRate.findMany({ where: { baseCode: this.pivot } });
    return rows.map((c) => {
      const r = latest.find((x) => x.quoteCode === c.code);
      return {
        code: c.code,
        names: c.name,
        symbol: c.symbol,
        decimals: c.decimals,
        isActive: c.isActive,
        isPivot: c.code === this.pivot,
        rateToPivot: this.rates.get(c.code) ?? null,
        rateUpdatedAt: r?.updatedAt ?? null,
        rateSource: r?.source ?? null,
      };
    });
  }

  async rateTable() {
    await this.ensure();
    return { pivot: this.pivot, rates: Object.fromEntries(this.rates) };
  }

  // ---------------------------------------------------------------- admin
  async upsertCurrency(data: { code: string; name: Record<string, string>; symbol: string; decimals: number; isActive?: boolean }) {
    const row = await this.prisma.currency.upsert({
      where: { code: data.code },
      update: { name: data.name, symbol: data.symbol, decimals: data.decimals, isActive: data.isActive ?? true },
      create: { code: data.code, name: data.name, symbol: data.symbol, decimals: data.decimals, isActive: data.isActive ?? true },
    });
    await this.refresh();
    return row;
  }

  /** Met à jour un taux puis recalcule le prix pivot de toutes les annonces dans cette devise. */
  async setRate(quoteCode: string, rate: number, source = 'manual') {
    const pivot = await this.pivotCode();
    const exists = await this.prisma.currency.findUnique({ where: { code: quoteCode } });
    if (!exists) throw E.notFound('errors.currency.notFound');
    const row = await this.prisma.exchangeRate.upsert({
      where: { baseCode_quoteCode: { baseCode: pivot, quoteCode } },
      update: { rate: new Prisma.Decimal(rate), source },
      create: { baseCode: pivot, quoteCode, rate: new Prisma.Decimal(rate), source },
    });
    const updated = await this.prisma.$executeRaw`
      UPDATE "Listing" SET "priceInPivot" = "priceAmount" / ${rate}
      WHERE "currencyCode" = ${quoteCode} AND "priceAmount" IS NOT NULL`;
    this.logger.log(`Taux ${pivot}/${quoteCode} = ${rate} — ${updated} annonce(s) recalculée(s)`);
    await this.refresh();
    return row;
  }
}
