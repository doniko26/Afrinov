import { Injectable, Logger } from '@nestjs/common';
import { ListingStatus, ListingType, NotificationType, Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PacksService } from '../packs/packs.service';
import { E } from '../common/errors';
import { CategoriesService } from '../categories/categories.service';
import { wantedMatchWhere } from './wanted.logic';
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
    private readonly categories: CategoriesService,
    private readonly packs: PacksService,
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

  // ---------------------------------------------------------------- demandes (« je recherche »)
  /** Alerte créée toute seule à la publication d'une demande ; l'utilisateur peut la couper dans ses recherches. */
  async ensureWantedAlert(userId: string, wanted: { id: string; title: string }) {
    if (await this.findWantedAlert(userId, wanted.id)) return;
    await this.prisma.savedSearch.create({
      data: { userId, name: wanted.title.slice(0, 80), query: { wantedId: wanted.id }, notify: true, lastNotifiedAt: new Date() },
    });
  }

  async removeWantedAlert(userId: string, wantedId: string) {
    const row = await this.findWantedAlert(userId, wantedId);
    if (row) await this.prisma.savedSearch.deleteMany({ where: { id: row.id } });
  }

  private findWantedAlert(userId: string, wantedId: string) {
    return this.prisma.savedSearch.findFirst({ where: { userId, query: { path: ['wantedId'], equals: wantedId } } });
  }

  /** Filtre des offres qui correspondent à une demande. */
  async matchWhere(wanted: Parameters<typeof wantedMatchWhere>[0] & { categoryId: string }) {
    const [category, ids, attributes] = await Promise.all([
      this.categories.getById(wanted.categoryId),
      this.categories.descendantIds(wanted.categoryId),
      this.categories.attributesFor(wanted.categoryId),
    ]);
    return wantedMatchWhere(wanted, ids, category.listingTypes, attributes);
  }

  /**
   * Alertes. `saved` : recherches enregistrées (chaque matin) ;
   * `wanted` : demandes publiées, vérifiées toutes les 5 minutes pour prévenir sans attendre.
   */
  async runAlerts(kind: 'saved' | 'wanted' = 'saved'): Promise<number> {
    let sent = 0;
    const all = await this.prisma.savedSearch.findMany({
      where: { notify: true, user: { status: 'ACTIVE' } },
      take: 5000,
    });
    const searches = all.filter((s) => Boolean((s.query as { wantedId?: string }).wantedId) === (kind === 'wanted'));
    if (!searches.length) return 0;
    if (kind === 'wanted') {
      // aucune nouvelle offre depuis le plus ancien passage : rien à calculer
      const oldest = new Date(Math.min(...searches.map((s) => (s.lastNotifiedAt ?? s.createdAt).getTime())));
      const fresh = await this.prisma.listing.count({
        where: { status: ListingStatus.ACTIVE, deletedAt: null, type: { not: ListingType.WANTED }, publishedAt: { gt: oldest } },
      });
      if (!fresh) return 0;
    }
    for (const s of searches) {
      try {
        const since = s.lastNotifiedAt ?? s.createdAt;
        const startedAt = new Date(); // une annonce publiée pendant le calcul sera vue au passage suivant
        const wantedId = (s.query as { wantedId?: string }).wantedId;
        let where: Prisma.ListingWhereInput;
        if (wantedId) {
          const wanted = await this.prisma.listing.findFirst({ where: { id: wantedId, sellerId: s.userId, deletedAt: null } });
          if (!wanted || wanted.type !== ListingType.WANTED || wanted.status === ListingStatus.ARCHIVED || wanted.status === ListingStatus.SOLD) {
            await this.prisma.savedSearch.deleteMany({ where: { id: s.id } });
            continue;
          }
          if (wanted.status !== ListingStatus.ACTIVE) continue; // en attente de validation ou expirée
          where = await this.matchWhere(wanted);
        } else {
          where = {
            AND: [
              await this.search.buildWhere(plainToInstance(SearchListingsDto, s.query as Record<string, unknown>)),
              { NOT: { sellerId: s.userId } },
            ],
          };
        }
        const locked = await this.packs.userLock(s.userId);
        if (locked) where = { AND: [where, { countryCode: locked }] };
        const count = await this.prisma.listing.count({ where: { AND: [where, { publishedAt: { gt: since, lte: startedAt } }] } });
        if (count > 0) {
          await this.notifications.notify({
            userId: s.userId,
            type: NotificationType.SAVED_SEARCH,
            key: wantedId ? 'savedSearch.wantedMatch' : 'savedSearch.newResults',
            params: { count, name: s.name },
            data: wantedId ? { savedSearchId: s.id, matchesFor: wantedId } : { savedSearchId: s.id, query: s.query },
          });
          sent++;
        }
        await this.prisma.savedSearch.update({ where: { id: s.id }, data: { lastNotifiedAt: startedAt } });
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
