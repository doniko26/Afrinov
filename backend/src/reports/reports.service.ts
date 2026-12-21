import { Injectable } from '@nestjs/common';
import { ListingStatus, NotificationType, Prisma, ReportStatus, ReportTarget } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { E } from '../common/errors';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser } from '../common/types';
import { AdminReportsDto, CreateReportDto } from './dto/reports.dto';

/** Libellés lisibles des motifs, pour l'alerte envoyée à l'équipe. */
const REASON_LABEL: Record<string, string> = {
  SCAM: 'arnaque',
  FAKE_LISTING: 'fausse annonce',
  PROHIBITED_ITEM: 'article interdit',
  INAPPROPRIATE: 'contenu inapproprié',
  DUPLICATE: 'doublon',
  WRONG_CATEGORY: 'mauvaise catégorie',
  WRONG_PRICE: 'prix trompeur',
  HARASSMENT: 'harcèlement',
  OTHER: 'autre motif',
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async create(reporter: AuthUser, dto: CreateReportDto) {
    const data: Prisma.ReportUncheckedCreateInput = { reporterId: reporter.id, targetType: dto.targetType, reason: dto.reason, details: dto.details };
    let listingToCheck: string | null = null;

    switch (dto.targetType) {
      case ReportTarget.LISTING: {
        const l = await this.prisma.listing.findUnique({ where: { id: dto.targetId }, select: { id: true, sellerId: true } });
        if (!l) throw E.badRequest('errors.report.invalidTarget');
        if (l.sellerId === reporter.id) throw E.badRequest('errors.listing.ownListing');
        data.listingId = l.id;
        data.reportedUserId = l.sellerId;
        listingToCheck = l.id;
        break;
      }
      case ReportTarget.USER: {
        if (dto.targetId === reporter.id) throw E.badRequest('errors.user.cannotTargetSelf');
        const u = await this.prisma.user.findUnique({ where: { id: dto.targetId }, select: { id: true } });
        if (!u) throw E.badRequest('errors.report.invalidTarget');
        data.reportedUserId = u.id;
        break;
      }
      case ReportTarget.MESSAGE: {
        const m = await this.prisma.message.findUnique({ where: { id: dto.targetId }, include: { conversation: true } });
        // on ne peut signaler qu'un message reçu dans une de ses conversations
        const member = m && (m.conversation.buyerId === reporter.id || m.conversation.sellerId === reporter.id);
        if (!m || !member || m.senderId === reporter.id) throw E.badRequest('errors.report.invalidTarget');
        data.messageId = m.id;
        data.reportedUserId = m.senderId;
        break;
      }
      case ReportTarget.REVIEW: {
        const r = await this.prisma.review.findUnique({ where: { id: dto.targetId } });
        if (!r) throw E.badRequest('errors.report.invalidTarget');
        data.reviewId = r.id;
        data.reportedUserId = r.authorId;
        break;
      }
    }

    const duplicate = await this.prisma.report.findFirst({
      where: {
        reporterId: reporter.id,
        targetType: dto.targetType,
        status: { in: [ReportStatus.OPEN, ReportStatus.IN_REVIEW] },
        listingId: data.listingId ?? undefined,
        messageId: data.messageId ?? undefined,
        reviewId: data.reviewId ?? undefined,
        ...(dto.targetType === ReportTarget.USER ? { reportedUserId: data.reportedUserId } : {}),
      },
    });
    if (duplicate) throw E.conflict('errors.report.duplicate');

    const report = await this.prisma.report.create({ data });
    if (listingToCheck) await this.autoSuspend(listingToCheck);
    // tout signalement alerte immédiatement l'équipe (administrateurs, support, modérateurs…) — sans jamais bloquer le signalant
    await this.alertStaff(report.id, dto.targetType, dto.reason, data).catch(() => undefined);
    return { id: report.id, status: report.status };
  }

  /** Personnes à prévenir : super-admins + tout rôle qui peut voir ou traiter les signalements. */
  private async staffToAlert(excludeId: string): Promise<string[]> {
    const rows = await this.prisma.user.findMany({
      where: {
        status: 'ACTIVE',
        id: { not: excludeId },
        roles: {
          some: {
            role: { OR: [{ key: 'SUPER_ADMIN' }, { permissions: { some: { permission: { key: { in: ['reports.handle', 'reports.view'] } } } } }] },
          },
        },
      },
      select: { id: true },
      take: 200,
    });
    return rows.map((r) => r.id);
  }

  private async alertStaff(reportId: string, targetType: ReportTarget, reason: string, data: Prisma.ReportUncheckedCreateInput): Promise<void> {
    const staff = await this.staffToAlert(String(data.reporterId));
    if (!staff.length) return;
    // nombre de signalements encore ouverts sur le même élément (annonce, personne, message ou avis)
    const open = await this.prisma.report.count({
      where: {
        status: { in: [ReportStatus.OPEN, ReportStatus.IN_REVIEW] },
        targetType,
        ...(data.listingId ? { listingId: data.listingId } : {}),
        ...(data.messageId ? { messageId: data.messageId } : {}),
        ...(data.reviewId ? { reviewId: data.reviewId } : {}),
        ...(targetType === ReportTarget.USER ? { reportedUserId: data.reportedUserId } : {}),
      },
    });
    let target: string = targetType.toLowerCase();
    if (data.listingId) {
      const l = await this.prisma.listing.findUnique({ where: { id: data.listingId }, select: { title: true, reference: true } });
      if (l) target = `${l.title} (${l.reference})`;
    }
    for (const userId of staff) {
      await this.notifications.notify({
        userId,
        type: NotificationType.SYSTEM,
        key: 'report.new',
        params: { target, reason: REASON_LABEL[String(reason)] ?? String(reason), count: open },
        data: { reportId, adminPath: '/reports', ...(data.listingId ? { listingId: data.listingId } : {}) },
      });
    }
  }

  /** Suspension automatique après N signalements distincts (paramètre reports.autoSuspendThreshold). */
  private async autoSuspend(listingId: string): Promise<void> {
    const threshold = await this.settings.number('reports.autoSuspendThreshold');
    const reporters = await this.prisma.report.groupBy({
      by: ['reporterId'],
      where: { listingId, status: { in: [ReportStatus.OPEN, ReportStatus.IN_REVIEW] } },
    });
    const listing = await this.prisma.listing.update({ where: { id: listingId }, data: { reportCount: reporters.length } });
    if (threshold > 0 && reporters.length >= threshold && listing.status === ListingStatus.ACTIVE) {
      await this.prisma.listing.update({ where: { id: listingId }, data: { status: ListingStatus.SUSPENDED, isFlagged: true } });
      await this.audit.log({ action: 'listing.auto_suspend', entityType: 'Listing', entityId: listingId, metadata: { reports: reporters.length } });
      await this.notifications.notify({
        userId: listing.sellerId,
        type: NotificationType.LISTING,
        key: 'listing.suspended',
        params: { listing: listing.title, reason: '—' },
        data: { listingId },
      });
    }
  }

  async adminList(q: AdminReportsDto) {
    const where: Prisma.ReportWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.targetType ? { targetType: q.targetType } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.report.findMany({
        where,
        include: {
          reporter: { select: { id: true, displayName: true } },
          reportedUser: { select: { id: true, displayName: true, status: true } },
          listing: { select: { id: true, reference: true, title: true, status: true } },
          message: { select: { id: true, body: true, attachmentUrl: true, createdAt: true } },
          review: { select: { id: true, rating: true, comment: true } },
        },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.report.count({ where }),
    ]);
    return paginate(rows, total, q.page, q.limit);
  }

  async handle(actor: AuthUser, id: string, status: 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED', resolution?: string) {
    const report = await this.prisma.report.findUnique({ where: { id } });
    if (!report) throw E.notFound();
    const updated = await this.prisma.report.update({
      where: { id },
      data: { status: status as ReportStatus, resolution, handledById: actor.id, handledAt: new Date() },
    });
    if (report.listingId && status !== 'IN_REVIEW') {
      const open = await this.prisma.report.groupBy({
        by: ['reporterId'],
        where: { listingId: report.listingId, status: { in: [ReportStatus.OPEN, ReportStatus.IN_REVIEW] } },
      });
      await this.prisma.listing.update({ where: { id: report.listingId }, data: { reportCount: open.length } });
    }
    await this.audit.log({ actorId: actor.id, action: `report.${status.toLowerCase()}`, entityType: 'Report', entityId: id, metadata: { resolution } });
    return updated;
  }
}
