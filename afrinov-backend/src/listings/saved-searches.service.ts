import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { E } from '../common/errors';
import { ListingsSearchService } from './listings-search.service';
import { SavedSearchDto, SearchListingsDto } from './dto/listings.dto';

const MAX_SAVED = 30;

@Injectable()
export class SavedSearchesService {
  private readonly logger = new Logger(SavedSearchesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly search: ListingsSearchService,
    private readonly notifications: NotificationsService,
  ) {}

  list(userId: string) {
    return this.prisma.savedSearch.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }

  async create(userId: string, dto: SavedSearchDto) {
    const count = await this.prisma.savedSearch.count({ where: { userId } });
    if (count >= MAX_SAVED) throw E.badRequest('errors.common.validation', undefined, [`max ${MAX_SAVED}`]);
    const query = this.sanitize(dto.query);
    await this.search.buildWhere(plainToInstance(SearchListingsDto, query)); // valide la requête
    return this.prisma.savedSearch.create({
      data: { userId, name: dto.name, query: query as Prisma.InputJsonValue, notify: dto.notify ?? true, lastNotifiedAt: new Date() },
    });
  }

  async update(userId: string, id: string, dto: Partial<SavedSearchDto>) {
    const row = await this.prisma.savedSearch.findFirst({ where: { id, userId } });
    if (!row) throw E.notFound();
    return this.prisma.savedSearch.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.notify !== undefined ? { notify: dto.notify } : {}),
        ...(dto.query ? { query: this.sanitize(dto.query) as Prisma.InputJsonValue } : {}),
      },
    });
  }

  async remove(userId: string, id: string) {
    await this.prisma.savedSearch.deleteMany({ where: { id, userId } });
    return { success: true };
  }

  /** Alertes : prévient l'utilisateur des nouvelles annonces correspondant à ses recherches. */
  async runAlerts(): Promise<number> {
    let sent = 0;
    const searches = await this.prisma.savedSearch.findMany({
      where: { notify: true, user: { status: 'ACTIVE' } },
      take: 5000,
    });
    for (const s of searches) {
      try {
        const since = s.lastNotifiedAt ?? s.createdAt;
        const where = await this.search.buildWhere(plainToInstance(SearchListingsDto, s.query as Record<string, unknown>));
        const count = await this.prisma.listing.count({
          where: { AND: [where, { publishedAt: { gt: since } }, { NOT: { sellerId: s.userId } }] },
        });
        if (count > 0) {
          await this.notifications.notify({
            userId: s.userId,
            type: NotificationType.SAVED_SEARCH,
            key: 'savedSearch.newResults',
            params: { count, name: s.name },
            data: { savedSearchId: s.id, query: s.query },
          });
          sent++;
        }
        await this.prisma.savedSearch.update({ where: { id: s.id }, data: { lastNotifiedAt: new Date() } });
      } catch (e) {
        this.logger.warn(`Alerte ${s.id} ignorée : ${(e as Error).message}`);
      }
    }
    return sent;
  }

  private sanitize(query: Record<string, unknown>): Record<string, unknown> {
    const allowed = [
      'q', 'category', 'type', 'countryCode', 'cityId', 'regionId', 'minPrice', 'maxPrice', 'priceCurrency',
      'lat', 'lng', 'radiusKm', 'filters', 'condition', 'sellerType', 'deliveryAvailable', 'urgent', 'negotiable', 'sort',
    ];
    return Object.fromEntries(Object.entries(query).filter(([k, v]) => allowed.includes(k) && v !== undefined && v !== null));
  }
}
