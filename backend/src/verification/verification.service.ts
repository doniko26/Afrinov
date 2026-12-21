import { Injectable } from '@nestjs/common';
import { offerSignal } from '../listings/wanted.logic';
import { ConfigService } from '@nestjs/config';
import { AccountType, ListingStatus, NotificationType, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { StorageService } from '../storage/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../audit/audit.service';
import { PacksService } from '../packs/packs.service';
import { GrowthService } from '../growth/growth.service';
import { E } from '../common/errors';
import { hashToken } from '../common/utils/crypto.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser } from '../common/types';
import { BusinessDocumentDto } from './verification.dto';

type Upload = Express.Multer.File;

/** Contrôles que le staff doit cocher avant de valider une pièce d'identité. */
export const IDENTITY_CHECKS = ['faceMatch', 'nameMatch', 'documentValid'] as const;
const LEGAL_DOC_TYPES = ['RCCM', 'TAX_ID'];

/**
 * Anti-arnaque : pas de publication sans pièce d'identité + selfie (tenant la pièce et un code du jour),
 * documents d'entreprise pour les professionnels, revue humaine côte à côte par les employés.
 */
@Injectable()
export class VerificationService {
  private readonly pepper: string;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly growth: GrowthService,
    private readonly packs: PacksService,
  ) {
    this.pepper = config.get<string>('tokenPepper') ?? '';
  }

  // ================================================================ code de défi (selfie)
  /** Code à 4 chiffres du jour, à écrire sur une feuille tenue à côté du visage : prouve que le selfie est récent. */
  challengeCode(userId: string, daysAgo = 0): string {
    const day = new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
    return (parseInt(hashToken(`${userId}:${day}`, this.pepper).slice(0, 8), 16) % 10_000).toString().padStart(4, '0');
  }

  private validChallenge(userId: string, code?: string): boolean {
    if (!code) return false;
    return code === this.challengeCode(userId) || code === this.challengeCode(userId, 1);
  }

  /** Règles d'identité d'un pays : le pack surcharge les réglages globaux (null = on garde le global). */
  async rules(countryCode?: string | null): Promise<{ required: boolean; requireSelfie: boolean; requireBusiness: boolean }> {
    const pack = countryCode ? await this.packs.get(countryCode) : null;
    const [required, requireSelfie, requireBusiness] = await Promise.all([
      this.settings.bool('verification.requiredToPublish'),
      this.settings.bool('verification.requireSelfie'),
      this.settings.bool('verification.requireBusinessDocsForPro'),
    ]);
    // [21/12/2026] Les annonces sont publiées SANS vérification préalable : la pièce d'identité n'est plus une condition
    // (ni les documents d'entreprise). Elle reste fortement encouragée (rappels réguliers + mention « vendeur vérifié »
    // pour les acheteurs). Les anciens réglages (`verification.requiredToPublish`, options par pays) ne bloquent plus rien.
    void required;
    void requireBusiness;
    return {
      required: false,
      requireSelfie: pack?.selfieRequired ?? requireSelfie,
      requireBusiness: false,
    };
  }

  // ================================================================ état pour l'application
  async myStatus(user: AuthUser) {
    const [u, last, docs] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { identityStatus: true, accountType: true, countryCode: true } }),
      this.prisma.identityDocument.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } }),
      this.prisma.businessDocument.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } }),
    ]);
    const { required, requireSelfie, requireBusiness } = await this.rules(u.countryCode);
    return {
      required,
      identity: {
        status: u.identityStatus,
        documentType: last?.documentType ?? null,
        rejectionReason: last?.status === VerificationStatus.REJECTED ? last.rejectionReason : null,
        submittedAt: last?.createdAt ?? null,
        requireSelfie,
        challengeCode: this.challengeCode(user.id),
      },
      business: {
        required: requireBusiness && u.accountType === AccountType.PROFESSIONAL,
        documents: docs.map((d) => ({ id: d.id, docType: d.docType, number: d.number, status: d.status, rejectionReason: d.rejectionReason, createdAt: d.createdAt })),
      },
    };
  }

  // ================================================================ identité
  async submitIdentity(
    userId: string,
    dto: { documentType: string; challengeCode?: string },
    files: { front?: Upload[]; back?: Upload[]; selfie?: Upload[] },
  ) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { identityStatus: true, countryCode: true } });
    if (u.identityStatus === VerificationStatus.VERIFIED) throw E.conflict('errors.identity.alreadyVerified');
    if (u.identityStatus === VerificationStatus.PENDING) throw E.conflict('errors.identity.alreadyPending');

    const front = files.front?.[0];
    const back = files.back?.[0];
    const selfie = files.selfie?.[0];
    if (!front) throw E.badRequest('errors.upload.missing');
    if (dto.documentType !== 'PASSPORT' && !back) throw E.badRequest('errors.identity.backRequired');
    const needSelfie = (await this.rules(u.countryCode)).requireSelfie;
    if (needSelfie) {
      if (!selfie) throw E.badRequest('errors.identity.selfieRequired');
      if (!this.validChallenge(userId, dto.challengeCode)) throw E.badRequest('errors.identity.invalidChallenge');
    }

    const folder = `identity/${userId}`;
    const frontKey = await this.storage.savePrivateImage(front.buffer, folder);
    const backKey = back ? await this.storage.savePrivateImage(back.buffer, folder) : null;
    const selfieKey = selfie ? await this.storage.savePrivateImage(selfie.buffer, folder) : null;
    const doc = await this.prisma.identityDocument.create({
      data: { userId, documentType: dto.documentType, frontKey, backKey, selfieKey, challengeCode: needSelfie ? dto.challengeCode : null },
    });
    await this.prisma.user.update({ where: { id: userId }, data: { identityStatus: VerificationStatus.PENDING } });
    return { id: doc.id, status: doc.status };
  }

  /** Le staff doit avoir coché les contrôles obligatoires pour valider. */
  assertChecklist(checklist?: Record<string, boolean>, hasChallenge = false): void {
    const required = hasChallenge ? [...IDENTITY_CHECKS, 'codeVisible'] : [...IDENTITY_CHECKS];
    if (!required.every((k) => checklist?.[k] === true)) throw E.badRequest('errors.identity.checklistIncomplete');
  }

  /** Après décision du staff : libère (ou refuse) les annonces qui attendaient la vérification. */
  async onIdentityDecision(userId: string, status: 'VERIFIED' | 'REJECTED'): Promise<void> {
    if (status === 'VERIFIED') await this.growth.rewardReferral(userId).catch(() => undefined);
    const held = await this.prisma.listing.findMany({ where: { sellerId: userId, awaitingIdentity: true, status: ListingStatus.PENDING_REVIEW, deletedAt: null } });
    if (!held.length) return;
    if (status === 'REJECTED') {
      await this.prisma.listing.updateMany({
        where: { id: { in: held.map((l) => l.id) } },
        data: { awaitingIdentity: false, status: ListingStatus.REJECTED, rejectionReason: 'Vérification d’identité refusée' },
      });
      return;
    }
    const pre = (await this.settings.get<string>('moderation.mode')) === 'PRE';
    const now = new Date();
    for (const l of held) {
      const goesLive = !pre && !l.isFlagged;
      await this.prisma.listing.update({
        where: { id: l.id },
        data: { awaitingIdentity: false, ...(goesLive ? { status: ListingStatus.ACTIVE, publishedAt: l.publishedAt ?? now } : {}) },
      });
      if (goesLive) {
        offerSignal.pending = true;
        await this.notifications.notify({ userId, type: NotificationType.LISTING, key: 'listing.approved', params: { listing: l.title }, data: { listingId: l.id } });
      }
    }
  }

  // ================================================================ barrière de publication
  /**
   * Appelée avant toute mise en ligne. DEPUIS LE 21/12/2026 : ne bloque et ne retient plus rien (voir rules()).
   * Ancien fonctionnement, conservé ici pour mémoire si l'exigence devait revenir :
   * - identité non fournie / refusée : publication bloquée ;
   * - identité en cours de validation : l'annonce est créée mais reste « en attente » jusqu'à la décision du staff ;
   * - compte professionnel : au moins un document d'entreprise envoyé.
   */
  async assertCanPublish(user: AuthUser, countryCode?: string): Promise<{ awaitingIdentity: boolean }> {
    const rules = await this.rules(countryCode);
    if (!rules.required) return { awaitingIdentity: false }; // toujours le cas depuis le 21/12/2026 : publication libre
    if (user.roles.length > 0) return { awaitingIdentity: false }; // comptes de gestion
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { identityStatus: true, accountType: true } });
    if (u.identityStatus !== VerificationStatus.VERIFIED && u.identityStatus !== VerificationStatus.PENDING) throw E.forbidden('errors.identity.required');
    if (u.accountType === AccountType.PROFESSIONAL && rules.requireBusiness) {
      const n = await this.prisma.businessDocument.count({ where: { userId: user.id, status: { not: VerificationStatus.REJECTED } } });
      if (!n) throw E.forbidden('errors.business.documentsRequired');
    }
    return { awaitingIdentity: u.identityStatus === VerificationStatus.PENDING };
  }

  // ================================================================ documents d'entreprise
  async submitBusinessDocument(user: AuthUser, dto: BusinessDocumentDto, file?: Upload) {
    if (user.accountType !== AccountType.PROFESSIONAL) throw E.forbidden('errors.business.professionalOnly');
    if (!file) throw E.badRequest('errors.upload.missing');
    const pending = await this.prisma.businessDocument.count({ where: { userId: user.id, status: VerificationStatus.PENDING } });
    if (pending >= 6) throw E.badRequest('errors.business.tooManyPending');
    const fileKey = await this.storage.savePrivateImage(file.buffer, `business/${user.id}`);
    const doc = await this.prisma.businessDocument.create({ data: { userId: user.id, docType: dto.docType, number: dto.number?.trim() || null, fileKey } });
    return { id: doc.id, status: doc.status };
  }

  /** Ajoute « qui a traité la pièce » aux lignes d'une file de vérification. */
  async withReviewers<T extends { reviewedById: string | null }>(rows: T[]) {
    const ids = [...new Set(rows.map((r) => r.reviewedById).filter((id): id is string => Boolean(id)))];
    const staff = ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, displayName: true } }) : [];
    return rows.map((r) => ({ ...r, reviewedByName: staff.find((s) => s.id === r.reviewedById)?.displayName ?? null }));
  }

  async businessQueue(page: number, limit: number, status: VerificationStatus = VerificationStatus.PENDING) {
    const where = { status };
    const [rows, total] = await Promise.all([
      this.prisma.businessDocument.findMany({
        where,
        include: { user: { select: { id: true, displayName: true, email: true, firstName: true, lastName: true, countryCode: true, identityStatus: true, shop: { select: { name: true, legalId: true } } } } },
        // en attente : la plus ancienne d'abord ; historique : la dernière traitée d'abord
        orderBy: status === VerificationStatus.PENDING ? { createdAt: 'asc' } : { reviewedAt: 'desc' },
        ...skipTake({ page, limit }),
      }),
      this.prisma.businessDocument.count({ where }),
    ]);
    const items = (await this.withReviewers(rows)).map(({ fileKey, ...d }) => ({ ...d, hasFile: Boolean(fileKey) }));
    return paginate(items, total, page, limit);
  }

  async businessFile(id: string) {
    const doc = await this.prisma.businessDocument.findUnique({ where: { id } });
    if (!doc) throw E.notFound();
    return this.storage.readPrivate(doc.fileKey);
  }

  async businessDecision(actor: AuthUser, id: string, status: 'VERIFIED' | 'REJECTED', reason?: string) {
    const doc = await this.prisma.businessDocument.findUnique({ where: { id } });
    if (!doc) throw E.notFound();
    await this.prisma.businessDocument.update({ where: { id }, data: { status, rejectionReason: status === 'REJECTED' ? reason ?? null : null, reviewedById: actor.id, reviewedAt: new Date() } });
    // badge « Entreprise vérifiée » : au moins un document légal (RCCM ou identifiant fiscal) validé
    const legal = await this.prisma.businessDocument.count({ where: { userId: doc.userId, status: VerificationStatus.VERIFIED, docType: { in: LEGAL_DOC_TYPES } } });
    await this.prisma.shop.updateMany({ where: { ownerId: doc.userId }, data: { isVerified: legal > 0 } });
    await this.audit.log({ actorId: actor.id, action: `business.${status.toLowerCase()}`, entityType: 'BusinessDocument', entityId: id, metadata: { reason } });
    await this.notifications.notify({
      userId: doc.userId,
      type: NotificationType.ACCOUNT,
      key: status === 'VERIFIED' ? 'account.businessVerified' : 'account.businessRejected',
      params: { reason: reason ?? '' },
    });
    return { status };
  }
}
