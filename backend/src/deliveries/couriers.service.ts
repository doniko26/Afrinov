import { Injectable } from '@nestjs/common';
import { CourierStatus, NotificationType, Prisma } from '@prisma/client';
import { PacksService } from '../packs/packs.service';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { PrismaService } from '../prisma/prisma.service';
import { CurrenciesService } from '../currencies/currencies.service';
import { GeoService } from '../geo/geo.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { toNumber } from '../common/utils/decimal.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser } from '../common/types';
import { AdminCouriersDto, CourierApplyDto, CourierUpdateDto, ListCouriersDto } from './dto/deliveries.dto';

export const COURIER_INCLUDE = {
  user: { select: { id: true, displayName: true, avatarUrl: true, phoneVerifiedAt: true, identityStatus: true, lastSeenAt: true } },
  baseCity: { select: { id: true, name: true, countryCode: true } },
  zones: { include: { city: { select: { id: true, name: true } } } },
} satisfies Prisma.CourierProfileInclude;

type CourierRow = Prisma.CourierProfileGetPayload<{ include: typeof COURIER_INCLUDE }>;

@Injectable()
export class CouriersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly currencies: CurrenciesService,
    private readonly geo: GeoService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly packs: PacksService,
    private readonly whatsapp: WhatsappService,
  ) {}

  present(c: CourierRow, withPrivate = false) {
    return {
      id: c.id,
      user: { id: c.user.id, displayName: c.user.displayName, avatarUrl: c.user.avatarUrl, lastSeenAt: c.user.lastSeenAt },
      badges: { phoneVerified: Boolean(c.user.phoneVerifiedAt), identityVerified: c.user.identityStatus === 'VERIFIED' },
      vehicleType: c.vehicleType,
      vehiclePlate: withPrivate ? c.vehiclePlate : undefined,
      baseCity: c.baseCity,
      zones: c.zones.map((z) => z.city),
      pricing: { basePrice: toNumber(c.basePrice), pricePerKm: toNumber(c.pricePerKm), currency: c.currencyCode },
      bio: c.bio,
      isAvailable: c.isAvailable,
      status: c.status,
      statusReason: withPrivate ? c.statusReason : undefined,
      rating: { average: Math.round(c.ratingAvg * 10) / 10, count: c.ratingCount },
      completedCount: c.completedCount,
      createdAt: c.createdAt,
    };
  }

  async apply(user: AuthUser, dto: CourierApplyDto) {
    if (await this.prisma.courierProfile.findUnique({ where: { userId: user.id } })) throw E.conflict('errors.courier.alreadyExists');
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { phoneVerifiedAt: true } });
    // numéro vérifié exigé seulement si la vérification WhatsApp est configurée : sinon personne ne pourrait candidater
    if (!u.phoneVerifiedAt && (await this.whatsapp.available())) throw E.forbidden('errors.auth.phoneNotVerified');
    const city = await this.geo.getCity(dto.baseCityId);
    const country = await this.geo.getCountry(city.countryCode);
    await this.packs.assertSameCountry(user.id, city.countryCode);
    const currencyCode = (dto.currencyCode ?? country.currencyCode).toUpperCase();
    await this.currencies.assertSupported(currencyCode);
    const zones = await this.validZones(dto.zoneCityIds ?? [], city.id);
    const row = await this.prisma.courierProfile.create({
      data: {
        userId: user.id,
        vehicleType: dto.vehicleType,
        vehiclePlate: dto.vehiclePlate,
        baseCityId: city.id,
        basePrice: dto.basePrice,
        pricePerKm: dto.pricePerKm,
        currencyCode,
        bio: dto.bio,
        zones: { create: zones.map((cityId) => ({ cityId })) },
      },
      include: COURIER_INCLUDE,
    });
    return this.present(row, true);
  }

  async me(userId: string) {
    const row = await this.prisma.courierProfile.findUnique({ where: { userId }, include: COURIER_INCLUDE });
    if (!row) throw E.notFound('errors.courier.notFound');
    return this.present(row, true);
  }

  async updateMe(userId: string, dto: CourierUpdateDto) {
    const current = await this.prisma.courierProfile.findUnique({ where: { userId } });
    if (!current) throw E.notFound('errors.courier.notFound');
    const nextCity = dto.baseCityId ? await this.geo.getCity(dto.baseCityId) : null;
    if (nextCity && nextCity.id !== current.baseCityId) await this.packs.assertSameCountry(userId, nextCity.countryCode);
    const baseCityId = nextCity?.id ?? current.baseCityId;
    const { zoneCityIds, ...rest } = dto;
    await this.prisma.$transaction(async (tx) => {
      await tx.courierProfile.update({ where: { userId }, data: { ...rest, baseCityId } });
      if (zoneCityIds) {
        const zones = await this.validZones(zoneCityIds, baseCityId);
        await tx.courierZone.deleteMany({ where: { courierId: current.id } });
        await tx.courierZone.createMany({ data: zones.map((cityId) => ({ courierId: current.id, cityId })) });
      }
    });
    return this.me(userId);
  }

  async setAvailability(userId: string, isAvailable: boolean) {
    if (isAvailable) {
      const current = await this.prisma.courierProfile.findUnique({ where: { userId }, select: { baseCity: { select: { countryCode: true } } } });
      if (current?.baseCity) await this.packs.assertSameCountry(userId, current.baseCity.countryCode);
    }
    const res = await this.prisma.courierProfile.updateMany({ where: { userId }, data: { isAvailable } });
    if (!res.count) throw E.notFound('errors.courier.notFound');
    return { isAvailable };
  }

  /** Annuaire public des livreurs validés (choix direct par le marchand). */
  async list(q: ListCouriersDto) {
    const where: Prisma.CourierProfileWhereInput = {
      status: CourierStatus.APPROVED,
      user: { status: 'ACTIVE' },
      ...(q.available !== undefined ? { isAvailable: q.available } : {}),
      ...(q.vehicleType ? { vehicleType: q.vehicleType } : {}),
      ...(q.cityId ? { OR: [{ baseCityId: q.cityId }, { zones: { some: { cityId: q.cityId } } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.courierProfile.findMany({
        where,
        include: COURIER_INCLUDE,
        orderBy: [{ isAvailable: 'desc' }, { ratingAvg: 'desc' }, { completedCount: 'desc' }],
        ...skipTake(q),
      }),
      this.prisma.courierProfile.count({ where }),
    ]);
    return paginate(rows.map((r) => this.present(r)), total, q.page, q.limit);
  }

  async one(id: string) {
    const row = await this.prisma.courierProfile.findUnique({ where: { id }, include: COURIER_INCLUDE });
    if (!row || row.status !== CourierStatus.APPROVED) throw E.notFound('errors.courier.notFound');
    const owner = await this.prisma.user.findUnique({ where: { id: row.userId }, select: { status: true } });
    if (owner?.status !== 'ACTIVE') throw E.notFound('errors.courier.notFound');
    return this.present(row);
  }

  // ---------------------------------------------------------------- admin
  async adminList(q: AdminCouriersDto) {
    const where: Prisma.CourierProfileWhereInput = q.status ? { status: q.status } : {};
    const [rows, total] = await Promise.all([
      this.prisma.courierProfile.findMany({ where, include: COURIER_INCLUDE, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.courierProfile.count({ where }),
    ]);
    return paginate(rows.map((r) => this.present(r, true)), total, q.page, q.limit);
  }

  async decide(actor: AuthUser, id: string, status: 'APPROVED' | 'REJECTED' | 'SUSPENDED', reason?: string) {
    const row = await this.prisma.courierProfile.findUnique({ where: { id } });
    if (!row) throw E.notFound('errors.courier.notFound');
    const updated = await this.prisma.courierProfile.update({
      where: { id },
      data: {
        status: status as CourierStatus,
        statusReason: reason ?? null,
        ...(status === 'APPROVED' ? { approvedById: actor.id, approvedAt: new Date() } : { isAvailable: false }),
      },
      include: COURIER_INCLUDE,
    });
    await this.audit.log({ actorId: actor.id, action: `courier.${status.toLowerCase()}`, entityType: 'CourierProfile', entityId: id, metadata: { reason } });
    await this.notifications.notify({
      userId: row.userId,
      type: NotificationType.ACCOUNT,
      key: status === 'APPROVED' ? 'courier.approved' : 'courier.rejected',
      params: { reason: reason ?? '' },
    });
    return this.present(updated, true);
  }

  private async validZones(ids: string[], baseCityId: string): Promise<string[]> {
    const unique = [...new Set([baseCityId, ...ids])];
    const found = await this.prisma.city.findMany({ where: { id: { in: unique }, isActive: true }, select: { id: true } });
    return found.map((c) => c.id);
  }
}
