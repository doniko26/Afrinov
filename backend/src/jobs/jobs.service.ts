import { Injectable } from '@nestjs/common';
import { ApplicationStatus, ListingStatus, ListingType, NotificationType, Prisma } from '@prisma/client';
import { PacksService } from '../packs/packs.service';
import { PrismaService } from '../prisma/prisma.service';
import { StatsService } from '../stats/stats.service';
import { StorageService } from '../storage/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { I18nService } from '../i18n/i18n.service';
import { BillingService } from '../billing/billing.service';
import { E } from '../common/errors';
import { toNumber } from '../common/utils/decimal.util';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import type { AuthUser, Lang } from '../common/types';
import { USER_PUBLIC_SELECT, toPublicUser } from '../users/user.mapper';
import { ListApplicationsDto, TalentSearchDto, UpsertProfessionalProfileDto } from './dto/jobs.dto';

const PROFILE_INCLUDE = {
  user: { select: USER_PUBLIC_SELECT },
  city: { select: { id: true, name: true, countryCode: true } },
  experiences: { orderBy: { startDate: 'desc' } },
  educations: { orderBy: { year: 'desc' } },
} satisfies Prisma.ProfessionalProfileInclude;

type ProfileRow = Prisma.ProfessionalProfileGetPayload<{ include: typeof PROFILE_INCLUDE }>;

/**
 * Emploi & talents : CV en ligne (techniciens, artisans, ingénieurs, jeunes diplômés),
 * annuaire de talents pour les recruteurs, candidatures aux offres d'emploi.
 */
@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly i18n: I18nService,
    private readonly billing: BillingService,
    private readonly stats: StatsService,
    private readonly packs: PacksService,
  ) {}

  private present(p: ProfileRow, full = false, unlocked = true) {
    return {
      id: p.id,
      user: toPublicUser(p.user),
      headline: p.headline,
      summary: p.summary,
      trades: p.trades,
      skills: p.skills,
      languages: p.languages,
      experienceYears: p.experienceYears,
      educationLevel: p.educationLevel,
      availability: p.availability,
      expectedSalary: full ? toNumber(p.expectedSalary) : undefined,
      currencyCode: p.currencyCode,
      city: p.city,
      isOpenToWork: p.isOpenToWork,
      isPublic: p.isPublic,
      cvUrl: unlocked ? this.storage.documentUrl(p.cvUrl) : null,
      cvLocked: !unlocked && Boolean(p.cvUrl),
      experiences: p.experiences,
      educations: p.educations,
      viewCount: full ? p.viewCount : undefined,
      updatedAt: p.updatedAt,
    };
  }

  async myProfile(userId: string) {
    const p = await this.prisma.professionalProfile.findUnique({ where: { userId }, include: PROFILE_INCLUDE });
    if (!p) throw E.notFound('errors.job.profileRequired');
    return this.present(p, true);
  }

  async upsertProfile(userId: string, dto: UpsertProfessionalProfileDto) {
    if (dto.cityId) {
      const city = await this.prisma.city.findUnique({ where: { id: dto.cityId } });
      if (!city) throw E.badRequest('errors.listing.cityInvalid');
      await this.packs.assertSameCountry(userId, city.countryCode);
    }
    const { experiences, educations, ...rest } = dto;
    const clean = {
      ...rest,
      trades: rest.trades?.map((t) => t.trim().toLowerCase()).filter(Boolean),
      skills: rest.skills?.map((s) => s.trim()).filter(Boolean),
      currencyCode: rest.currencyCode?.toUpperCase(),
    };
    await this.prisma.$transaction(async (tx) => {
      const profile = await tx.professionalProfile.upsert({
        where: { userId },
        update: clean,
        create: { ...clean, userId, trades: clean.trades ?? [], skills: clean.skills ?? [], languages: clean.languages ?? [] },
      });
      if (experiences) {
        await tx.workExperience.deleteMany({ where: { profileId: profile.id } });
        await tx.workExperience.createMany({
          data: experiences.map((e) => ({
            profileId: profile.id,
            title: e.title,
            company: e.company,
            location: e.location,
            startDate: new Date(e.startDate),
            endDate: e.endDate ? new Date(e.endDate) : null,
            description: e.description,
          })),
        });
      }
      if (educations) {
        await tx.education.deleteMany({ where: { profileId: profile.id } });
        await tx.education.createMany({ data: educations.map((e) => ({ profileId: profile.id, ...e })) });
      }
    });
    return this.myProfile(userId);
  }

  async uploadCv(userId: string, file?: Express.Multer.File) {
    if (!file) throw E.badRequest('errors.upload.missing');
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId } });
    if (!profile) throw E.badRequest('errors.job.profileRequired');
    const savedKey = await this.storage.savePrivatePdf(file.buffer, `cv/${userId}`);
    const oldKey = this.storage.keyFromUrl(profile.cvUrl);
    await this.prisma.professionalProfile.update({ where: { userId }, data: { cvUrl: savedKey } });
    // l'ancien fichier reste tant qu'une candidature déjà envoyée pointe dessus
    if (oldKey && !(await this.prisma.jobApplication.count({ where: { applicantId: userId, cvUrl: profile.cvUrl } }))) await this.storage.delete(oldKey);
    return { cvUrl: this.storage.documentUrl(savedKey) };
  }

  /** Annuaire public des talents (recruteurs, particuliers cherchant un technicien…). */
  async talents(q: TalentSearchDto, viewer?: AuthUser) {
    const viewerId = viewer?.id;
    const countryCode = (await this.packs.userLock(viewerId)) ?? q.countryCode;
    const and: Prisma.ProfessionalProfileWhereInput[] = [{ isPublic: true, user: { status: 'ACTIVE' } }];
    // un recruteur ne doit pas se voir lui-même parmi les candidats
    if (viewerId) and.push({ userId: { not: viewerId } });
    if (q.openToWork !== undefined) and.push({ isOpenToWork: q.openToWork });
    if (q.cityId) and.push({ cityId: q.cityId });
    if (countryCode) and.push({ city: { countryCode: countryCode.toUpperCase() } });
    if (q.trade) and.push({ trades: { has: q.trade.trim().toLowerCase() } });
    if (q.minExperience !== undefined) and.push({ experienceYears: { gte: q.minExperience } });
    if (q.educationLevel) and.push({ educationLevel: q.educationLevel });
    if (q.q) {
      const term = q.q.trim();
      and.push({
        OR: [
          { headline: { contains: term, mode: 'insensitive' } },
          { summary: { contains: term, mode: 'insensitive' } },
          { skills: { has: term } },
          { trades: { has: term.toLowerCase() } },
        ],
      });
    }
    const where: Prisma.ProfessionalProfileWhereInput = { AND: and };
    const [rows, total] = await Promise.all([
      this.prisma.professionalProfile.findMany({
        where,
        include: PROFILE_INCLUDE,
        orderBy: [{ isOpenToWork: 'desc' }, { updatedAt: 'desc' }],
        ...skipTake(q),
      }),
      this.prisma.professionalProfile.count({ where }),
    ]);
    // un CV contient téléphone et adresse : jamais pour un visiteur anonyme ; si l'accès est payant, offre Recruteur requise
    const unlocked = Boolean(viewer) && (await this.billing.canAccessTalents(viewer));
    return paginate(rows.map((r) => this.present(r, false, unlocked)), total, q.page, q.limit);
  }

  async talent(id: string, viewer?: AuthUser) {
    const viewerId = viewer?.id;
    const p = await this.prisma.professionalProfile.findUnique({ where: { id }, include: PROFILE_INCLUDE });
    if (!p || (!p.isPublic && p.userId !== viewerId)) throw E.notFound();
    if (p.userId !== viewerId) await this.prisma.professionalProfile.update({ where: { id }, data: { viewCount: { increment: 1 } } });
    const unlocked = Boolean(viewer) && (p.userId === viewerId || (await this.billing.canAccessTalents(viewer)));
    return this.present(p, p.userId === viewerId, unlocked);
  }

  // ---------------------------------------------------------------- candidatures
  async apply(user: AuthUser, listingId: string, coverLetter?: string, file?: Express.Multer.File) {
    const listing = await this.prisma.listing.findFirst({ where: { id: listingId, deletedAt: null } });
    if (!listing || listing.type !== ListingType.JOB_OFFER) throw E.badRequest('errors.job.notJobOffer');
    if (listing.status !== ListingStatus.ACTIVE) throw E.badRequest('errors.listing.notActive');
    if (listing.sellerId === user.id) throw E.badRequest('errors.listing.ownListing');
    const existing = await this.prisma.jobApplication.findUnique({ where: { listingId_applicantId: { listingId, applicantId: user.id } } });
    if (existing && existing.status !== ApplicationStatus.WITHDRAWN) throw E.conflict('errors.job.alreadyApplied');
    let cvUrl: string | null = null;
    if (file) cvUrl = await this.storage.savePrivatePdf(file.buffer, `applications/${listingId}`);
    else cvUrl = (await this.prisma.professionalProfile.findUnique({ where: { userId: user.id }, select: { cvUrl: true } }))?.cvUrl ?? null;

    // une candidature retirée peut être renvoyée : on la réactive au lieu d'en créer une seconde (contrainte d'unicité)
    const app = existing
      ? await this.prisma.jobApplication.update({ where: { id: existing.id }, data: { status: ApplicationStatus.SUBMITTED, coverLetter, cvUrl } })
      : await this.prisma.jobApplication.create({ data: { listingId, applicantId: user.id, coverLetter, cvUrl } });
    if (!existing) {
      await this.prisma.listing.update({ where: { id: listingId }, data: { contactCount: { increment: 1 } } });
      this.stats.track(listingId, 'contacts');
    }
    const applicant = await this.prisma.user.findUnique({ where: { id: user.id }, select: { displayName: true } });
    await this.notifications.notify({
      userId: listing.sellerId,
      type: NotificationType.JOB_APPLICATION,
      key: 'job.newApplication',
      params: { name: applicant?.displayName ?? '', listing: listing.title },
      data: { listingId, applicationId: app.id },
    });
    return { ...app, cvUrl: this.storage.documentUrl(app.cvUrl) }; // jamais la clé brute : lien signé pour son propriétaire
  }

  async applicationsForListing(user: AuthUser, listingId: string, q: ListApplicationsDto) {
    const listing = await this.prisma.listing.findUnique({ where: { id: listingId } });
    if (!listing || listing.sellerId !== user.id) throw E.notFound('errors.listing.notFound');
    const where: Prisma.JobApplicationWhereInput = { listingId, ...(q.status ? { status: q.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where,
        include: {
          applicant: {
            select: {
              ...USER_PUBLIC_SELECT,
              professionalProfile: { select: { id: true, headline: true, experienceYears: true, skills: true, educationLevel: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.jobApplication.count({ where }),
    ]);
    const items = rows.map(({ applicant, ...a }) => ({
      ...a,
      cvUrl: this.storage.documentUrl(a.cvUrl),
      applicant: { ...toPublicUser(applicant), professionalProfile: applicant.professionalProfile },
    }));
    return paginate(items, total, q.page, q.limit);
  }

  async setStatus(user: AuthUser, applicationId: string, status: ApplicationStatus) {
    const app = await this.prisma.jobApplication.findUnique({ where: { id: applicationId }, include: { listing: true, applicant: { select: { locale: true } } } });
    if (!app || app.listing.sellerId !== user.id || app.status === ApplicationStatus.WITHDRAWN) throw E.notFound('errors.job.notFound');
    const updatedRow = await this.prisma.jobApplication.update({ where: { id: applicationId }, data: { status } });
    const updated = { ...updatedRow, cvUrl: this.storage.documentUrl(updatedRow.cvUrl) };
    const lang = app.applicant.locale as Lang;
    await this.notifications.notify({
      userId: app.applicantId,
      type: NotificationType.JOB_APPLICATION,
      key: 'job.statusChanged',
      params: { listing: app.listing.title, status: this.i18n.t(`enums.ApplicationStatus.${status}`, lang) },
      data: { listingId: app.listingId, applicationId },
    });
    return updated;
  }

  async myApplications(userId: string, q: ListApplicationsDto) {
    const where: Prisma.JobApplicationWhereInput = { applicantId: userId, ...(q.status ? { status: q.status } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.jobApplication.findMany({
        where,
        include: { listing: { select: { id: true, reference: true, title: true, status: true, city: { select: { name: true } }, seller: { select: { id: true, displayName: true, avatarUrl: true } } } } },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.jobApplication.count({ where }),
    ]);
    return paginate(rows.map((r) => ({ ...r, cvUrl: this.storage.documentUrl(r.cvUrl) })), total, q.page, q.limit);
  }

  async withdraw(userId: string, applicationId: string) {
    const res = await this.prisma.jobApplication.updateMany({
      where: { id: applicationId, applicantId: userId, status: { notIn: [ApplicationStatus.HIRED, ApplicationStatus.WITHDRAWN] } },
      data: { status: ApplicationStatus.WITHDRAWN },
    });
    if (!res.count) throw E.notFound('errors.job.notFound');
    return { status: ApplicationStatus.WITHDRAWN };
  }
}
