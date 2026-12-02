import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { E } from '../common/errors';
import { DEFAULT_SETTINGS } from './settings.defaults';

/** Paramètres plateforme avec cache mémoire (rafraîchi toutes les 60 s ou à chaque modification). */
@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);
  private cache = new Map<string, unknown>();
  private loadedAt = 0;
  private readonly ttlMs = 60_000;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    await this.reload().catch((e) => this.logger.warn(`Chargement des paramètres : ${e.message}`));
  }

  async reload(): Promise<void> {
    const rows = await this.prisma.appSetting.findMany();
    this.cache = new Map(rows.map((r) => [r.key, r.value as unknown]));
    this.loadedAt = Date.now();
  }

  private async ensureFresh(): Promise<void> {
    if (Date.now() - this.loadedAt > this.ttlMs) await this.reload();
  }

  async get<T>(key: string): Promise<T> {
    await this.ensureFresh();
    if (this.cache.has(key)) return this.cache.get(key) as T;
    return DEFAULT_SETTINGS[key]?.value as T;
  }

  async number(key: string): Promise<number> {
    return Number(await this.get<number>(key));
  }

  async bool(key: string): Promise<boolean> {
    return Boolean(await this.get<boolean>(key));
  }

  async publicSettings(): Promise<Record<string, unknown>> {
    const rows = await this.prisma.appSetting.findMany({ where: { isPublic: true } });
    const out: Record<string, unknown> = {};
    for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) if (def.isPublic) out[key] = def.value;
    for (const r of rows) out[r.key] = r.value;
    return out;
  }

  /** Tous les paramètres : ceux en base + les valeurs par défaut pas encore personnalisées. */
  async list() {
    const rows = await this.prisma.appSetting.findMany({ orderBy: { key: 'asc' } });
    const known = new Set(rows.map((r) => r.key));
    const defaults = Object.entries(DEFAULT_SETTINGS)
      .filter(([key]) => !known.has(key))
      .map(([key, def]) => ({ key, value: def.value, description: def.description, isPublic: def.isPublic, updatedById: null, updatedAt: null, isDefault: true }));
    return [...rows.map((r) => ({ ...r, isDefault: false })), ...defaults].sort((a, b) => a.key.localeCompare(b.key));
  }

  async update(key: string, value: unknown, userId: string, description?: string, isPublic?: boolean) {
    const def = DEFAULT_SETTINGS[key];
    const existing = await this.prisma.appSetting.findUnique({ where: { key } });
    if (!def && !existing && description === undefined) throw E.notFound('errors.setting.notFound');
    const row = await this.prisma.appSetting.upsert({
      where: { key },
      update: {
        value: value as Prisma.InputJsonValue,
        updatedById: userId,
        ...(description !== undefined ? { description } : {}),
        ...(isPublic !== undefined ? { isPublic } : {}),
      },
      create: {
        key,
        value: value as Prisma.InputJsonValue,
        description: description ?? def?.description,
        isPublic: isPublic ?? def?.isPublic ?? false,
        updatedById: userId,
      },
    });
    await this.reload();
    return row;
  }
}
