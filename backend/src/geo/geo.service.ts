import { Injectable } from '@nestjs/common';
import { Locale } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { E } from '../common/errors';
import { PacksService } from '../packs/packs.service';
import { localize, slugify } from '../common/utils/text.util';
import type { Lang } from '../common/types';

@Injectable()
export class GeoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly packs: PacksService,
  ) {}

  /**
   * Pays proposés. `scope` : « listing » (défaut) = pays où l'on publie et achète ; « residence » = pays où l'on
   * peut habiter (inscription, profil), y compris la France ou les USA une fois leur pack ouvert.
   * Un pays sans pack garde le comportement historique ; un pack brouillon ou suspendu masque le pays.
   */
  async countries(lang: Lang, includeInactive = false, scope: 'listing' | 'residence' = 'listing') {
    const closed = includeInactive ? new Set<string>() : (await this.packs.allowedCountryCodes(scope)).deny;
    const rows = await this.prisma.country.findMany({
      where: includeInactive ? {} : { isActive: true, ...(closed.size ? { code: { notIn: [...closed] } } : {}) },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      include: { _count: { select: { cities: true } } },
    });
    return rows.map((c) => ({
      code: c.code,
      name: localize(c.name, lang),
      names: c.name,
      dialCode: c.dialCode,
      flag: c.flag,
      currencyCode: c.currencyCode,
      defaultLocale: c.defaultLocale,
      phoneRegex: c.phoneRegex,
      isActive: c.isActive,
      citiesCount: c._count.cities,
    }));
  }

  async regions(countryCode: string) {
    return this.prisma.region.findMany({
      where: { countryCode: countryCode.toUpperCase(), isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async cities(countryCode: string, q?: string, regionId?: string, includeInactive = false) {
    return this.prisma.city.findMany({
      where: {
        countryCode: countryCode.toUpperCase(),
        ...(includeInactive ? {} : { isActive: true }),
        ...(regionId ? { regionId } : {}),
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: {
        id: true, name: true, slug: true, latitude: true, longitude: true, regionId: true, region: { select: { name: true } },
        ...(includeInactive ? { isActive: true, sortOrder: true, _count: { select: { listings: true } } } : {}),
      },
      take: includeInactive ? 1000 : 200,
    });
  }

  async getCity(id: string) {
    const city = await this.prisma.city.findUnique({ where: { id } });
    if (!city || !city.isActive) throw E.badRequest('errors.listing.cityInvalid');
    return city;
  }

  async getCountry(code: string) {
    const c = await this.prisma.country.findUnique({ where: { code: code.toUpperCase() } });
    if (!c) throw E.notFound('errors.geo.countryNotFound');
    return c;
  }

  // ---------------------------------------------------------------- admin
  async upsertCountry(code: string, data: {
    name: Record<string, string>; dialCode: string; flag?: string; currencyCode: string;
    defaultLocale?: Locale; phoneRegex?: string; isActive?: boolean; sortOrder?: number;
  }) {
    const cc = code.toUpperCase();
    return this.prisma.country.upsert({
      where: { code: cc },
      update: data,
      create: { code: cc, ...data },
    });
  }

  async createCity(data: { countryCode: string; name: string; regionName?: string; latitude?: number; longitude?: number; sortOrder?: number }) {
    const countryCode = data.countryCode.toUpperCase();
    await this.getCountry(countryCode);
    let regionId: string | undefined;
    if (data.regionName) {
      const region = await this.prisma.region.upsert({
        where: { countryCode_slug: { countryCode, slug: slugify(data.regionName) } },
        update: {},
        create: { countryCode, name: data.regionName, slug: slugify(data.regionName) },
      });
      regionId = region.id;
    }
    return this.prisma.city.create({
      data: {
        countryCode,
        regionId,
        name: data.name,
        slug: slugify(data.name),
        latitude: data.latitude,
        longitude: data.longitude,
        sortOrder: data.sortOrder ?? 0,
      },
    });
  }

  async updateCity(id: string, data: { name?: string; latitude?: number; longitude?: number; isActive?: boolean; sortOrder?: number }) {
    const city = await this.prisma.city.findUnique({ where: { id } });
    if (!city) throw E.notFound('errors.geo.cityNotFound');
    return this.prisma.city.update({
      where: { id },
      data: { ...data, ...(data.name ? { slug: slugify(data.name) } : {}) },
    });
  }
}
