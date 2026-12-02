import { Injectable } from '@nestjs/common';
import { AccountType, ListingStatus, UserStatus, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AccessControlService } from '../auth/access-control.service';
import { TokenService } from '../auth/token.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { normalizePhone, slugify } from '../common/utils/text.util';
import { randomToken } from '../common/utils/crypto.util';
import { toPrivateUser, toPublicUser, USER_PUBLIC_SELECT } from './user.mapper';
import { IdentityDto, UpdateMeDto, UpsertShopDto } from './dto/users.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly currencies: CurrenciesService,
    private readonly realtime: RealtimeGateway,
    private readonly access: AccessControlService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { roles: { include: { role: true } }, shop: true, city: { select: { id: true, name: true } } },
    });
    const access = await this.access.get(userId);
    return { ...toPrivateUser(user), permissions: access?.permissions ?? [] };
  }

  async updateMe(userId: string, dto: UpdateMeDto) {
    const { phone, ...rest } = dto;
    const data: Record<string, unknown> = { ...rest };
    // champs texte optionnels : une chaîne vide efface la valeur ; le reste est nettoyé des espaces
    for (const key of ['firstName', 'lastName', 'bio', 'jobTitle', 'addressLine', 'neighborhood', 'postalCode', 'whatsappNumber'] as const) {
      if (typeof dto[key] === 'string') data[key] = dto[key]!.trim() || null;
    }
    if (typeof dto.displayName === 'string') data.displayName = dto.displayName.trim();
    if (dto.countryCode) {
      const country = await this.prisma.country.findUnique({ where: { code: dto.countryCode.toUpperCase() } });
      if (!country) throw E.badRequest('errors.geo.countryNotFound');
      data.countryCode = country.code;
    }
    if (dto.cityId === '') {
      data.cityId = null;
    } else if (dto.cityId) {
      const city = await this.prisma.city.findUnique({ where: { id: dto.cityId } });
      if (!city) throw E.badRequest('errors.listing.cityInvalid');
      data.countryCode = city.countryCode;
    }
    if (dto.preferredCurrencyCode) {
      data.preferredCurrencyCode = dto.preferredCurrencyCode.toUpperCase();
      await this.currencies.assertSupported(data.preferredCurrencyCode as string);
    }
    if (typeof data.whatsappNumber === 'string') data.whatsappNumber = normalizePhone(data.whatsappNumber);
    if (typeof phone === 'string') {
      const current = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { country: true } });
      const next = phone.trim() ? normalizePhone(phone, current.country?.dialCode) : null;
      if (next !== current.phone) {
        if (next) {
          const taken = await this.prisma.user.findFirst({ where: { phone: next, NOT: { id: userId } }, select: { id: true } });
          if (taken) throw E.conflict('errors.auth.phoneTaken');
        }
        data.phone = next;
        data.phoneVerifiedAt = null; // un nouveau numéro doit être revérifié
      }
    }
    await this.prisma.user.update({ where: { id: userId }, data });
    await this.audit.log({ actorId: userId, action: 'account.profile.update', entityType: 'User', entityId: userId, metadata: { fields: Object.keys(dto) } });
    return this.me(userId);
  }

  /** Dernières actions effectuées par le compte (journal personnel). */
  async myActivity(userId: string, limit = 30) {
    const rows = await this.prisma.auditLog.findMany({
      where: { actorId: userId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 100),
      select: { id: true, action: true, entityType: true, entityId: true, ip: true, userAgent: true, createdAt: true },
    });
    return rows;
  }

  async updateAvatar(userId: string, file?: Express.Multer.File) {
    if (!file) throw E.badRequest('errors.upload.missing');
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const img = await this.storage.saveImage(file.buffer, `avatars/${userId}`, 512);
    await this.prisma.user.update({ where: { id: userId }, data: { avatarUrl: img.url } });
    await this.storage.deleteByUrl(user.avatarUrl);
    return { avatarUrl: img.url };
  }

  /**
   * Suppression RGPD : anonymisation, annonces archivées, sessions révoquées,
   * et effacement des fichiers personnels chez l'hébergeur (Cloudinary/S3) :
   * photos des annonces, avatar, logo et bannière de boutique, CV, pièces d'identité.
   */
  async deleteMe(userId: string) {
    const anon = `deleted-${userId}-${randomToken(6)}@deleted.afrinov`;
    const [user, shop, images, profile, identityDocs] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { avatarUrl: true } }),
      this.prisma.shop.findUnique({ where: { ownerId: userId }, select: { logoUrl: true, bannerUrl: true } }),
      this.prisma.listingImage.findMany({ where: { listing: { sellerId: userId } }, select: { storageKey: true } }),
      this.prisma.professionalProfile.findUnique({ where: { userId }, select: { cvUrl: true } }),
      this.prisma.identityDocument.findMany({ where: { userId }, select: { frontKey: true, backKey: true, selfieKey: true } }),
    ]);

    await this.prisma.$transaction([
      this.prisma.listing.updateMany({
        where: { sellerId: userId, status: { in: [ListingStatus.ACTIVE, ListingStatus.PENDING_REVIEW, ListingStatus.DRAFT] } },
        data: { status: ListingStatus.ARCHIVED },
      }),
      this.prisma.listingImage.deleteMany({ where: { listing: { sellerId: userId } } }),
      this.prisma.shop.updateMany({ where: { ownerId: userId }, data: { logoUrl: null, bannerUrl: null, description: null, website: null, address: null } }),
      this.prisma.professionalProfile.deleteMany({ where: { userId } }),
      this.prisma.identityDocument.deleteMany({ where: { userId } }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          status: UserStatus.DELETED,
          deletedAt: new Date(),
          email: anon,
          phone: null,
          whatsappNumber: null,
          googleId: null,
          passwordHash: null,
          firstName: null,
          lastName: null,
          bio: null,
          jobTitle: null,
          addressLine: null,
          neighborhood: null,
          postalCode: null,
          avatarUrl: null,
          displayName: 'Utilisateur supprimé',
        },
      }),
      this.prisma.pushToken.deleteMany({ where: { userId } }),
    ]);
    await this.tokens.revokeAll(userId);
    this.access.invalidate(userId);

    // Fichiers : après la transaction (la base ne référence plus rien) ; un échec est journalisé, jamais bloquant.
    const files: Promise<void>[] = [
      ...images.map((i) => this.storage.deleteImage(i.storageKey)),
      this.storage.deleteByUrl(user.avatarUrl),
      this.storage.deleteByUrl(shop?.logoUrl),
      this.storage.deleteByUrl(shop?.bannerUrl),
      this.storage.delete(this.storage.keyFromUrl(profile?.cvUrl)),
      ...identityDocs.flatMap((d) => [d.frontKey, d.backKey, d.selfieKey].map((k) => this.storage.delete(k))),
    ];
    await Promise.allSettled(files);

    await this.audit.log({ actorId: userId, action: 'user.delete.self', entityType: 'User', entityId: userId });
    return { success: true };
  }

  async publicProfile(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { ...USER_PUBLIC_SELECT, status: true, bio: true } });
    if (!user || user.status === UserStatus.DELETED || user.status === UserStatus.BANNED) throw E.notFound('errors.user.notFound');
    const [activeListings, soldListings, completedSales] = await Promise.all([
      this.prisma.listing.count({ where: { sellerId: userId, status: ListingStatus.ACTIVE, deletedAt: null } }),
      this.prisma.listing.count({ where: { sellerId: userId, status: ListingStatus.SOLD } }),
      this.prisma.order.count({ where: { sellerId: userId, status: 'COMPLETED' } }),
    ]);
    const breakdown = await this.prisma.review.groupBy({
      by: ['rating'],
      where: { targetId: userId, isHidden: false },
      _count: { _all: true },
    });
    return {
      ...toPublicUser(user),
      bio: user.bio,
      isOnline: this.realtime.isOnline(userId),
      stats: { activeListings, soldListings, completedSales },
      ratingBreakdown: [5, 4, 3, 2, 1].map((r) => ({ rating: r, count: breakdown.find((b) => b.rating === r)?._count._all ?? 0 })),
    };
  }

  /** Statistiques vendeur pour l'espace "Mes annonces". */
  async myStats(userId: string) {
    const [byStatus, totals, orders] = await Promise.all([
      this.prisma.listing.groupBy({ by: ['status'], where: { sellerId: userId, deletedAt: null }, _count: { _all: true } }),
      this.prisma.listing.aggregate({
        where: { sellerId: userId, deletedAt: null },
        _sum: { viewCount: true, favoriteCount: true, contactCount: true },
      }),
      this.prisma.order.groupBy({ by: ['status'], where: { sellerId: userId }, _count: { _all: true } }),
    ]);
    return {
      listings: Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])),
      views: totals._sum.viewCount ?? 0,
      favorites: totals._sum.favoriteCount ?? 0,
      contacts: totals._sum.contactCount ?? 0,
      orders: Object.fromEntries(orders.map((o) => [o.status, o._count._all])),
    };
  }

  // ---------------------------------------------------------------- boutique pro
  async upsertShop(userId: string, dto: UpsertShopDto) {
    const slugBase = slugify(dto.name);
    const existing = await this.prisma.shop.findUnique({ where: { ownerId: userId } });
    const clash = await this.prisma.shop.findFirst({ where: { slug: slugBase, NOT: { ownerId: userId } } });
    const slug = clash ? `${slugBase}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, '')}` : slugBase;
    const shop = existing
      ? await this.prisma.shop.update({ where: { ownerId: userId }, data: { ...dto, slug: existing.name === dto.name ? existing.slug : slug } })
      : await this.prisma.shop.create({ data: { ...dto, slug, ownerId: userId } });
    await this.prisma.user.update({ where: { id: userId }, data: { accountType: AccountType.PROFESSIONAL } });
    await this.prisma.listing.updateMany({ where: { sellerId: userId, shopId: null }, data: { shopId: shop.id } });
    this.access.invalidate(userId);
    return shop;
  }

  async shopLogo(userId: string, file?: Express.Multer.File, kind: 'logo' | 'banner' = 'logo') {
    if (!file) throw E.badRequest('errors.upload.missing');
    const shop = await this.prisma.shop.findUnique({ where: { ownerId: userId } });
    if (!shop) throw E.notFound();
    const img = await this.storage.saveImage(file.buffer, `shops/${shop.id}`, kind === 'logo' ? 512 : 1600);
    const updated = await this.prisma.shop.update({ where: { id: shop.id }, data: kind === 'logo' ? { logoUrl: img.url } : { bannerUrl: img.url } });
    // l'ancienne image n'est plus référencée : on la supprime chez l'hébergeur
    await this.storage.deleteByUrl(kind === 'logo' ? shop.logoUrl : shop.bannerUrl);
    return updated;
  }

  async shopBySlug(slug: string) {
    const shop = await this.prisma.shop.findUnique({
      where: { slug },
      include: { owner: { select: USER_PUBLIC_SELECT } },
    });
    if (!shop) throw E.notFound();
    const listingsCount = await this.prisma.listing.count({ where: { shopId: shop.id, status: ListingStatus.ACTIVE } });
    const { owner, ...rest } = shop;
    return { ...rest, owner: toPublicUser(owner), listingsCount };
  }

  // ---------------------------------------------------------------- identité
  async submitIdentity(
    userId: string,
    dto: IdentityDto,
    files: { front?: Express.Multer.File[]; back?: Express.Multer.File[]; selfie?: Express.Multer.File[] },
  ) {
    const front = files.front?.[0];
    if (!front) throw E.badRequest('errors.upload.missing');
    const frontKey = await this.storage.savePrivateImage(front.buffer, `identity/${userId}`);
    const backKey = files.back?.[0] ? await this.storage.savePrivateImage(files.back[0].buffer, `identity/${userId}`) : null;
    const selfieKey = files.selfie?.[0] ? await this.storage.savePrivateImage(files.selfie[0].buffer, `identity/${userId}`) : null;
    const doc = await this.prisma.identityDocument.create({
      data: { userId, documentType: dto.documentType, frontKey, backKey, selfieKey },
    });
    await this.prisma.user.update({ where: { id: userId }, data: { identityStatus: VerificationStatus.PENDING } });
    return { id: doc.id, status: doc.status };
  }

  // ---------------------------------------------------------------- blocage
  async block(userId: string, targetId: string) {
    if (userId === targetId) throw E.badRequest('errors.user.cannotTargetSelf');
    await this.prisma.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId: userId, blockedId: targetId } },
      update: {},
      create: { blockerId: userId, blockedId: targetId },
    });
    return { blocked: true };
  }

  async unblock(userId: string, targetId: string) {
    await this.prisma.userBlock.deleteMany({ where: { blockerId: userId, blockedId: targetId } });
    return { blocked: false };
  }

  async blockedList(userId: string) {
    const rows = await this.prisma.userBlock.findMany({
      where: { blockerId: userId },
      include: { blocked: { select: { id: true, displayName: true, avatarUrl: true } } },
    });
    return rows.map((r) => r.blocked);
  }
}
