import { Injectable } from '@nestjs/common';
import { AccountType, ListingStatus, UserStatus, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { PacksService } from '../packs/packs.service';
import { SettingsService } from '../settings/settings.service';
import { AccessControlService } from '../auth/access-control.service';
import { TokenService } from '../auth/token.service';
import { AuditService } from '../audit/audit.service';
import { VerificationService } from '../verification/verification.service';
import { E } from '../common/errors';
import { normalizePhone, phoneMatchesCountry, slugify } from '../common/utils/text.util';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { randomToken } from '../common/utils/crypto.util';
import { toPrivateUser, toPublicUser, USER_PUBLIC_SELECT } from './user.mapper';
import { ChangeCountryDto, IdentityDto, UpdateMeDto, UpsertShopDto } from './dto/users.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { cancelPendingOf } from '../orders/pending-orders';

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
    private readonly verification: VerificationService,
    private readonly packs: PacksService,
    private readonly settings: SettingsService,
    private readonly whatsapp: WhatsappService,
    private readonly notifications: NotificationsService,
  ) {}

  /** `sessionPermissions` : droits de la session en cours (vides tant que le code e-mail n'a pas été validé). */
  async me(userId: string, sessionPermissions?: string[]) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { roles: { include: { role: true } }, shop: true, city: { select: { id: true, name: true } } },
    });
    const state = await this.access.get(userId);
    const permissions = sessionPermissions ?? state?.permissions ?? [];
    const staff = Boolean(state && this.access.isStaff(state));
    return {
      ...toPrivateUser(user),
      permissions,
      lockedCountryCode: await this.packs.lockedCountry(user.countryCode),
      ...(await this.whatsapp.userFlags(Boolean(user.phoneVerifiedAt), staff)),
    };
  }

  async updateMe(userId: string, dto: UpdateMeDto, staff = false) {
    const { phone, ...rest } = dto;
    const data: Record<string, unknown> = { ...rest };
    // champs texte optionnels : une chaîne vide efface la valeur ; le reste est nettoyé des espaces
    for (const key of ['firstName', 'lastName', 'bio', 'jobTitle', 'addressLine', 'neighborhood', 'postalCode', 'whatsappNumber'] as const) {
      if (typeof dto[key] === 'string') data[key] = dto[key]!.trim() || null;
    }
    if (typeof dto.displayName === 'string') data.displayName = dto.displayName.trim();
    // Le pays du compte ne se change pas ici (voir changeCountry : nouveau numéro obligatoire),
    // sauf s'il n'est pas encore renseigné, ou pour un administrateur depuis le back-office.
    delete data.countryCode;
    const account = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { country: true } });
    const free = staff || !account.countryCode;
    let countryCode = account.countryCode;
    if (dto.countryCode && dto.countryCode.toUpperCase() !== countryCode) {
      if (!free) throw E.badRequest('errors.geo.countryLocked');
      const country = await this.prisma.country.findUnique({ where: { code: dto.countryCode.toUpperCase() } });
      if (!country) throw E.badRequest('errors.geo.countryNotFound');
      if (!staff && !this.packs.allows(await this.packs.get(country.code), 'residence')) throw E.badRequest('errors.pack.residenceClosed');
      countryCode = country.code;
      data.countryCode = countryCode;
      data.cityId = null; // l'ancienne ville appartient à l'ancien pays
    }
    if (dto.cityId === '') {
      data.cityId = null;
    } else if (dto.cityId) {
      const city = await this.prisma.city.findUnique({ where: { id: dto.cityId } });
      if (!city) throw E.badRequest('errors.listing.cityInvalid');
      if (countryCode !== city.countryCode) {
        if (!free) throw E.badRequest('errors.geo.countryLocked');
        data.countryCode = city.countryCode;
      }
      data.cityId = city.id;
    }
    if (dto.preferredCurrencyCode) {
      data.preferredCurrencyCode = dto.preferredCurrencyCode.toUpperCase();
      await this.currencies.assertSupported(data.preferredCurrencyCode as string);
    }
    if (typeof data.whatsappNumber === 'string') data.whatsappNumber = normalizePhone(data.whatsappNumber);
    if (typeof phone === 'string') {
      const next = phone.trim() ? normalizePhone(phone, account.country?.dialCode) : null;
      if (next !== account.phone) {
        if (next) {
          if (!staff && account.country && !phoneMatchesCountry(next, account.country)) throw E.badRequest('errors.auth.phoneCountry', { dialCode: account.country.dialCode });
          const taken = await this.prisma.user.findFirst({ where: { phone: next, NOT: { id: userId } }, select: { id: true } });
          if (taken) throw E.conflict('errors.auth.phoneTaken');
        }
        data.phone = next;
        data.phoneVerifiedAt = null; // un nouveau numéro doit être revérifié
      }
    }
    await this.prisma.user.update({ where: { id: userId }, data });
    if ('phoneVerifiedAt' in data) this.access.invalidate(userId);
    await this.audit.log({ actorId: userId, action: 'account.profile.update', entityType: 'User', entityId: userId, metadata: { fields: Object.keys(dto) } });
    return this.me(userId);
  }

  /**
   * Rattache le compte à un pays : premier choix, ou déménagement.
   * Un déménagement exige un numéro du nouveau pays et respecte un délai (réglage account.countryChangeDays),
   * pour que personne ne change de pays juste pour regarder ailleurs.
   * Si la vérification du numéro est exigée, il ne s'applique qu'une fois ce numéro prouvé (voir PhoneService).
   */
  async changeCountry(userId: string, dto: ChangeCountryDto, sessionPermissions?: string[]) {
    const plan = await this.prepareCountryChange(userId, dto.countryCode, dto.phone);
    const state = await this.access.get(userId);
    if (plan.moving && !(state && this.access.isStaff(state)) && (await this.whatsapp.required())) {
      return { ...(await this.me(userId, sessionPermissions)), pendingVerification: { countryCode: plan.country.code, phone: plan.phone } };
    }
    await this.applyCountry(userId, plan.country.code, plan.phone);
    return this.me(userId, sessionPermissions);
  }

  /** Contrôles d'un changement de pays, sans rien modifier. */
  async prepareCountryChange(userId: string, countryCode: string, rawPhone: string) {
    const country = await this.prisma.country.findUnique({ where: { code: countryCode.toUpperCase() } });
    if (!country || !country.isActive) throw E.badRequest('errors.geo.countryNotFound');
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const moving = Boolean(user.countryCode) && user.countryCode !== country.code;
    if (user.countryCode === country.code && user.phone) throw E.badRequest('errors.account.sameCountry');
    if (!this.packs.allows(await this.packs.get(country.code), 'residence')) throw E.badRequest('errors.pack.residenceClosed');

    const phone = normalizePhone(rawPhone, country.dialCode);
    if (!phoneMatchesCountry(phone, country)) throw E.badRequest('errors.auth.phoneCountry', { dialCode: country.dialCode });
    // quand le numéro sera prouvé par WhatsApp, seul un compte qui l'a lui aussi prouvé peut s'y opposer
    const provedLater = moving && (await this.whatsapp.required());
    const taken = await this.prisma.user.findFirst({
      where: { phone, NOT: { id: userId }, ...(provedLater ? { phoneVerifiedAt: { not: null } } : {}) },
      select: { id: true },
    });
    if (taken) throw E.conflict('errors.auth.phoneTaken');

    if (moving) {
      const days = await this.settings.number('account.countryChangeDays');
      const last = days > 0
        ? await this.prisma.auditLog.findFirst({
            where: { actorId: userId, action: 'account.country.change', createdAt: { gt: new Date(Date.now() - days * 86_400_000) } },
            orderBy: { createdAt: 'desc' },
            select: { createdAt: true },
          })
        : null;
      if (last) {
        const left = Math.ceil((last.createdAt.getTime() + days * 86_400_000 - Date.now()) / 86_400_000);
        throw E.badRequest('errors.account.countryCooldown', { days: left });
      }
    }
    return { country, phone, moving };
  }

  /** Applique un pays et son numéro (`verified` : numéro prouvé par WhatsApp). */
  async applyCountry(userId: string, countryCode: string, phone: string, verified = false) {
    const country = await this.prisma.country.findUniqueOrThrow({ where: { code: countryCode } });
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const moving = Boolean(user.countryCode) && user.countryCode !== country.code;
    const phoneData = verified ? { phone, phoneVerifiedAt: new Date() } : phone !== user.phone ? { phone, phoneVerifiedAt: null } : {};
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        countryCode: country.code,
        preferredCurrencyCode: country.currencyCode,
        ...phoneData,
        // l'ancienne adresse n'a plus de sens dans le nouveau pays
        ...(moving ? { cityId: null, neighborhood: null, addressLine: null, postalCode: null } : {}),
      },
    });
    // un livreur ne reste pas « disponible » dans la ville qu'il a quittée
    if (moving) await this.prisma.courierProfile.updateMany({ where: { userId }, data: { isAvailable: false } });
    // fiche artisan mise en pause et CV détaché de l'ancienne ville : les clients du pays quitté ne doivent plus le solliciter
    if (moving) await this.prisma.proProfile.updateMany({ where: { userId, status: 'PUBLISHED' }, data: { status: 'PAUSED' } });
    if (moving) await this.prisma.professionalProfile.updateMany({ where: { userId }, data: { cityId: null } });
    this.access.invalidate(userId);
    await this.audit.log({ actorId: userId, action: moving ? 'account.country.change' : 'account.country.set', entityType: 'User', entityId: userId, metadata: { from: user.countryCode, to: country.code } });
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
    await this.assertNothingInProgress(userId);
    // un compte de gestion ne se supprime pas avec le seul mot de passe : retirer d'abord son rôle
    if (await this.prisma.userRole.count({ where: { userId } })) throw E.conflict('errors.user.staffDelete');
    // avant l'anonymisation : la personne en face est prévenue que sa demande n'aboutira pas
    await cancelPendingOf({ prisma: this.prisma, notifications: this.notifications, realtime: this.realtime }, userId);
    const anon = `deleted-${userId}-${randomToken(6)}@deleted.afrinov`;
    const [user, shop, images, profile, identityDocs, businessDocs, applications, proPhotos] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { avatarUrl: true } }),
      this.prisma.shop.findUnique({ where: { ownerId: userId }, select: { logoUrl: true, bannerUrl: true } }),
      this.prisma.listingImage.findMany({ where: { listing: { sellerId: userId } }, select: { storageKey: true } }),
      this.prisma.professionalProfile.findUnique({ where: { userId }, select: { cvUrl: true } }),
      this.prisma.identityDocument.findMany({ where: { userId }, select: { frontKey: true, backKey: true, selfieKey: true } }),
      this.prisma.businessDocument.findMany({ where: { userId }, select: { fileKey: true } }),
      this.prisma.jobApplication.findMany({ where: { applicantId: userId, cvUrl: { not: null } }, select: { cvUrl: true } }),
      this.prisma.proPhoto.findMany({ where: { profile: { userId } }, select: { storageKey: true } }),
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
      this.prisma.businessDocument.deleteMany({ where: { userId } }),
      this.prisma.jobApplication.updateMany({ where: { applicantId: userId }, data: { cvUrl: null, coverLetter: null } }),
      this.prisma.proProfile.deleteMany({ where: { userId } }),
      this.prisma.proRequest.updateMany({ where: { clientId: userId, status: 'OPEN' }, data: { status: 'CANCELLED', closedAt: new Date() } }),
      this.prisma.courierProfile.updateMany({ where: { userId }, data: { status: 'SUSPENDED', isAvailable: false, bio: null, vehiclePlate: null } }),
      this.prisma.payoutAccount.deleteMany({ where: { userId } }),
      this.prisma.savedSearch.deleteMany({ where: { userId } }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          status: UserStatus.DELETED,
          deletedAt: new Date(),
          email: anon,
          phone: null,
          phoneVerifiedAt: null,
          whatsappNumber: null,
          googleId: null,
          passwordHash: null,
          pinHash: null,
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
      this.prisma.phoneVerification.deleteMany({ where: { userId } }),
    ]);
    await this.tokens.revokeAll(userId);
    this.access.invalidate(userId);
    this.realtime.disconnectUser(userId);

    // Fichiers : après la transaction (la base ne référence plus rien) ; un échec est journalisé, jamais bloquant.
    const files: Promise<void>[] = [
      ...images.map((i) => this.storage.deleteImage(i.storageKey)),
      this.storage.deleteByUrl(user.avatarUrl),
      this.storage.deleteByUrl(shop?.logoUrl),
      this.storage.deleteByUrl(shop?.bannerUrl),
      this.storage.delete(this.storage.keyFromUrl(profile?.cvUrl)),
      ...identityDocs.flatMap((d) => [d.frontKey, d.backKey, d.selfieKey].map((k) => this.storage.delete(k))),
      ...businessDocs.map((d) => this.storage.delete(d.fileKey)),
      ...applications.map((a) => this.storage.delete(this.storage.keyFromUrl(a.cvUrl))),
      ...proPhotos.map((p) => this.storage.deleteImage(p.storageKey)),
    ];
    await Promise.allSettled(files);

    await this.audit.log({ actorId: userId, action: 'user.delete.self', entityType: 'User', entityId: userId });
    return { success: true };
  }

  /** Commande engagée, argent bloqué ou à verser, course en cours : le compte doit rester le temps de régler. */
  private async assertNothingInProgress(userId: string): Promise<void> {
    const party = [{ buyerId: userId }, { sellerId: userId }];
    const [orders, rides] = await Promise.all([
      this.prisma.order.count({
        where: {
          OR: [
            { status: { in: ['ACCEPTED', 'IN_DELIVERY', 'DELIVERED', 'DISPUTED'] }, OR: party },
            { escrowStatus: 'HELD', buyerId: userId },
            { escrowStatus: 'RELEASED', sellerId: userId },
            // caution de location encore chez nous : à rendre ou à partager avant de partir
            { depositStatus: { in: ['HELD', 'CLAIMED', 'DISPUTED', 'TO_SETTLE'] }, OR: party },
          ],
        },
      }),
      this.prisma.deliveryRequest.count({ where: { status: { in: ['ASSIGNED', 'PICKED_UP'] }, courier: { userId } } }),
    ]);
    if (orders || rides) throw E.conflict('errors.user.hasActiveOrders');
    // une location confirmée à venir engage les deux personnes : à annuler avant de partir
    const rentals = await this.prisma.rentalBooking.count({ where: { OR: [{ renterId: userId }, { ownerId: userId }], status: 'ACCEPTED', endDate: { gt: new Date() } } });
    if (rentals) throw E.conflict('errors.user.hasActiveOrders');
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
      ? await this.prisma.shop.update({
          where: { ownerId: userId },
          data: {
            ...dto,
            slug: existing.name === dto.name ? existing.slug : slug,
            // le badge a été donné à un nom et une immatriculation précis
            ...(existing.name !== dto.name || (dto.legalId !== undefined && dto.legalId !== existing.legalId) ? { isVerified: false } : {}),
          },
        })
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
      include: { owner: { select: { ...USER_PUBLIC_SELECT, status: true } } },
    });
    if (!shop || shop.owner.status === UserStatus.BANNED || shop.owner.status === UserStatus.DELETED) throw E.notFound();
    const listingsCount = await this.prisma.listing.count({ where: { shopId: shop.id, status: ListingStatus.ACTIVE } });
    const { owner, ...rest } = shop;
    return { ...rest, owner: toPublicUser(owner), listingsCount };
  }

  /** Plan du site : boutiques publiques qui ont au moins une annonce en ligne. */
  async shopsSitemap(limit = 2000) {
    const rows = await this.prisma.shop.findMany({
      where: {
        owner: { status: { notIn: [UserStatus.BANNED, UserStatus.DELETED] } },
        listings: { some: { status: ListingStatus.ACTIVE, deletedAt: null } },
      },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: Math.min(limit, 5000),
    });
    return rows;
  }

  // ---------------------------------------------------------------- identité
  async submitIdentity(
    userId: string,
    dto: IdentityDto,
    files: { front?: Express.Multer.File[]; back?: Express.Multer.File[]; selfie?: Express.Multer.File[] },
  ) {
    return this.verification.submitIdentity(userId, dto, files);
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
