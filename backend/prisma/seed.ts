/**
 * Seed Occa’Z Market — idempotent (peut être relancé sans dupliquer ni écraser les réglages de l'admin).
 *   npx prisma db seed
 */
import { AttributeType, ListingType, Locale, Prisma, PrismaClient, PromotionType, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { PERMISSION_CATALOG } from '../src/common/constants/permissions';
import { DEFAULT_SETTINGS } from '../src/settings/settings.defaults';
import { CATEGORIES, CategorySeed } from './seed-data/categories';
import { COUNTRIES, CURRENCIES, PIVOT } from './seed-data/geo';
import { BANNED_TERMS, PROMOTION_PLANS, ROLES } from './seed-data/misc';
import { TRADE_GROUPS } from './seed-data/trades';
import { DIASPORA_COUNTRIES, DIASPORA_PACKS, PackSeed, WEST_AFRICA_CODES, westAfricaPack } from '../src/packs/packs.defaults';

const prisma = new PrismaClient();

const slugify = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

async function seedCurrencies() {
  for (const c of CURRENCIES) {
    await prisma.currency.upsert({
      where: { code: c.code },
      update: { name: c.name, symbol: c.symbol, decimals: c.decimals },
      create: { code: c.code, name: c.name, symbol: c.symbol, decimals: c.decimals },
    });
    // les taux existants ne sont pas écrasés (l'admin les maintient)
    await prisma.exchangeRate.upsert({
      where: { baseCode_quoteCode: { baseCode: PIVOT, quoteCode: c.code } },
      update: {},
      create: { baseCode: PIVOT, quoteCode: c.code, rate: new Prisma.Decimal(c.rate), source: 'seed' },
    });
  }
  console.log(`✓ ${CURRENCIES.length} devises`);
}

async function seedGeo() {
  let cities = 0;
  for (const [index, c] of COUNTRIES.entries()) {
    await prisma.country.upsert({
      where: { code: c.code },
      update: { name: c.name, dialCode: c.dialCode, flag: c.flag, currencyCode: c.currencyCode, defaultLocale: c.defaultLocale as Locale, phoneRegex: c.phoneRegex },
      create: { code: c.code, name: c.name, dialCode: c.dialCode, flag: c.flag, currencyCode: c.currencyCode, defaultLocale: c.defaultLocale as Locale, phoneRegex: c.phoneRegex, sortOrder: index },
    });
    for (const [i, [regionName, cityName, lat, lng]] of c.cities.entries()) {
      const region = await prisma.region.upsert({
        where: { countryCode_slug: { countryCode: c.code, slug: slugify(regionName) } },
        update: { name: regionName },
        create: { countryCode: c.code, name: regionName, slug: slugify(regionName) },
      });
      await prisma.city.upsert({
        where: { countryCode_slug: { countryCode: c.code, slug: slugify(cityName) } },
        update: { name: cityName, regionId: region.id, latitude: lat, longitude: lng },
        create: { countryCode: c.code, regionId: region.id, name: cityName, slug: slugify(cityName), latitude: lat, longitude: lng, sortOrder: i },
      });
      cities++;
    }
  }
  console.log(`✓ ${COUNTRIES.length} pays, ${cities} villes`);
}

/**
 * Packs pays : les pays d'Afrique de l'Ouest sont ouverts ; la France et les USA (pays de résidence de la
 * diaspora) sont créés en BROUILLON. Un pack existant n'est jamais modifié par le seed (réglages de l'admin préservés).
 */
async function seedPacks() {
  for (const [i, c] of DIASPORA_COUNTRIES.entries()) {
    await prisma.country.upsert({
      where: { code: c.code },
      update: {},
      create: { code: c.code, name: c.name, dialCode: c.dialCode, flag: c.flag, currencyCode: c.currencyCode, defaultLocale: c.defaultLocale as Locale, phoneRegex: c.phoneRegex, sortOrder: c.sortOrder + i },
    });
  }
  const seeds: PackSeed[] = [...WEST_AFRICA_CODES.map(westAfricaPack), ...DIASPORA_PACKS];
  let created = 0;
  for (const p of seeds) {
    if (!(await prisma.country.findUnique({ where: { code: p.countryCode } }))) continue;
    const exists = await prisma.countryPack.findUnique({ where: { countryCode: p.countryCode } });
    if (exists) continue;
    await prisma.countryPack.create({
      data: {
        countryCode: p.countryCode,
        status: p.status,
        listingEnabled: p.listingEnabled,
        residenceEnabled: p.residenceEnabled,
        payFromEnabled: p.payFromEnabled,
        payToEnabled: p.payToEnabled,
        chargeCurrency: p.chargeCurrency,
        payChannels: p.payChannels,
        provider: p.provider,
        payoutMethods: p.payoutMethods,
        ...(p.minPaymentPivot !== undefined ? { minPaymentPivot: p.minPaymentPivot } : {}),
        ...(p.maxPaymentPivot !== undefined ? { maxPaymentPivot: p.maxPaymentPivot } : {}),
        ...(p.kycThresholdPivot !== undefined ? { kycThresholdPivot: p.kycThresholdPivot } : {}),
        legal: p.legal as Prisma.InputJsonValue,
        compliance: p.complianceKeys.map((key) => ({ key, done: false })),
        notes: p.notes,
        activatedAt: p.status === 'ACTIVE' ? new Date() : null,
      },
    });
    created++;
  }
  console.log(`✓ packs pays (${created} créé(s))`);
}

async function seedCategory(cat: CategorySeed, parentId: string | null, sortOrder: number, parent?: CategorySeed): Promise<number> {
  const listingTypes = (cat.listingTypes ?? parent?.listingTypes ?? ['SALE', 'WANTED']) as ListingType[];
  const data = {
    parentId,
    name: cat.name,
    icon: cat.icon ?? parent?.icon,
    color: cat.color ?? parent?.color,
    listingTypes,
    minImages: cat.minImages ?? parent?.minImages ?? 0,
    priceRequired: cat.priceRequired ?? parent?.priceRequired ?? true,
    sortOrder,
  };
  const row = await prisma.category.upsert({ where: { slug: cat.slug }, update: data, create: { slug: cat.slug, ...data } });
  for (const [i, a] of (cat.attributes ?? []).entries()) {
    const attr = {
      label: a.label,
      type: a.type as AttributeType,
      options: a.options ? (a.options as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
      unit: a.unit ?? null,
      min: a.min ?? null,
      max: a.max ?? null,
      isRequired: a.isRequired ?? false,
      isFilterable: a.isFilterable ?? true,
      showOnCard: a.showOnCard ?? false,
      sortOrder: i,
    };
    await prisma.categoryAttribute.upsert({
      where: { categoryId_key: { categoryId: row.id, key: a.key } },
      update: attr,
      create: { ...attr, categoryId: row.id, key: a.key },
    });
  }
  let count = 1;
  for (const [i, child] of (cat.children ?? []).entries()) count += await seedCategory(child, row.id, i, cat);
  return count;
}

async function seedCategories() {
  let total = 0;
  for (const [i, c] of CATEGORIES.entries()) total += await seedCategory(c, null, i);
  console.log(`✓ ${total} catégories`);
}

async function seedRbac() {
  for (const p of PERMISSION_CATALOG) {
    await prisma.permission.upsert({ where: { key: p.key }, update: { group: p.group, description: p.description }, create: p });
  }
  const perms = await prisma.permission.findMany();
  for (const r of ROLES) {
    const role = await prisma.role.upsert({
      where: { key: r.key },
      update: { name: r.name, description: r.description, isSystem: true },
      create: { key: r.key, name: r.name, description: r.description, isSystem: true },
    });
    const existing = await prisma.rolePermission.count({ where: { roleId: role.id } });
    // on ne réécrit les permissions que pour SUPER_ADMIN (toujours complet) ou un rôle neuf
    if (r.key === 'SUPER_ADMIN' || existing === 0) {
      await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
      await prisma.rolePermission.createMany({
        data: perms.filter((p) => (r.permissions as string[]).includes(p.key)).map((p) => ({ roleId: role.id, permissionId: p.id })),
      });
    }
  }
  console.log(`✓ ${PERMISSION_CATALOG.length} permissions, ${ROLES.length} rôles`);
}

async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL ?? 'admin@afrinov.com').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 10) {
    console.warn('⚠ ADMIN_PASSWORD absent ou trop court (10 caractères min.) : compte admin non créé');
    return;
  }
  const role = await prisma.role.findUniqueOrThrow({ where: { key: 'SUPER_ADMIN' } });
  const user = await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      email,
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      displayName: process.env.ADMIN_DISPLAY_NAME ?? 'Admin Occa’Z Market',
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
      countryCode: 'GN',
      preferredCurrencyCode: 'GNF',
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: role.id } },
    update: {},
    create: { userId: user.id, roleId: role.id },
  });
  console.log(`✓ super-admin : ${email}`);
}

async function seedSettings() {
  for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.appSetting.upsert({
      where: { key },
      update: { description: def.description }, // la valeur choisie par l'admin est conservée
      create: { key, value: def.value as Prisma.InputJsonValue, description: def.description, isPublic: def.isPublic },
    });
  }
  console.log(`✓ ${Object.keys(DEFAULT_SETTINGS).length} paramètres`);
}

/** Métiers des artisans : les valeurs modifiées depuis l'administration ne sont jamais écrasées. */
async function seedTrades() {
  const i18n = (v: [string, string, string]) => ({ fr: v[0], en: v[1], pt: v[2] });
  const lists = (v: [string, string, string]) => ({ fr: v[0].split('|'), en: v[1].split('|'), pt: v[2].split('|') });
  let n = 0;
  for (const [gi, g] of TRADE_GROUPS.entries()) {
    const group = await prisma.tradeCategory.upsert({
      where: { key: g.key },
      update: {},
      create: { key: g.key, name: i18n(g.name), icon: g.icon, sortOrder: gi * 10 },
    });
    for (const [ti, t] of g.trades.entries()) {
      await prisma.tradeCategory.upsert({
        where: { key: t.key },
        update: {},
        create: { key: t.key, parentId: group.id, name: i18n(t.name), icon: t.icon, suggestedSkills: lists(t.skills), suggestedServices: lists(t.services), sortOrder: ti * 10 },
      });
      n++;
    }
  }
  console.log(`✓ ${TRADE_GROUPS.length} groupes et ${n} métiers d'artisans`);
}

async function seedTrust() {
  for (const b of BANNED_TERMS) {
    await prisma.bannedTerm.upsert({ where: { term: b.term }, update: {}, create: { term: b.term, action: b.action } });
  }
  for (const p of PROMOTION_PLANS) {
    await prisma.promotionPlan.upsert({
      where: { key: p.key },
      update: {},
      create: { ...p, type: p.type as PromotionType, price: new Prisma.Decimal(p.price) },
    });
  }
  console.log(`✓ ${BANNED_TERMS.length} termes surveillés, ${PROMOTION_PLANS.length} offres de mise en avant`);
}

async function main() {
  console.log('🌱 Seed Occa’Z Market…');
  await seedCurrencies();
  await seedGeo();
  await seedPacks();
  await seedRbac();
  await seedSettings();
  await seedCategories();
  await seedTrades();
  await seedTrust();
  await seedAdmin();
  console.log('✅ Terminé');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
