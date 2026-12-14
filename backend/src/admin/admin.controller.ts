import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { CurrentUser, ReqLang, RequirePermissions } from '../common/decorators';
import { paginate, skipTake } from '../common/dto/pagination.dto';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser, Lang } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { I18nService } from '../i18n/i18n.service';
import { E } from '../common/errors';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { VerificationQueueDto } from '../verification/verification.dto';
import { AdminUsersService } from './admin-users.service';
import { DashboardService } from './dashboard.service';
import { RolesService } from './roles.service';
import {
  AdminUpdateUserDto,
  AdminUsersDto,
  AuditQueryDto,
  BanUserDto,
  IdentityDecisionDto,
  MailTestDto,
  SetRolesDto,
  SuspendUserDto,
  UpdateSettingDto,
  UpsertRoleDto,
} from './dto/admin.dto';

@ApiTags('Admin — Tableau de bord')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly settings: SettingsService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly i18n: I18nService,
    private readonly whatsapp: WhatsappService,
  ) {}

  @RequirePermissions(PERMISSIONS.DASHBOARD_VIEW)
  @Get('dashboard')
  overview(@ReqLang() lang: Lang, @Query('days') days?: string) {
    return this.dashboard.overview(lang, Math.min(Math.max(parseInt(days ?? '30', 10) || 30, 1), 365));
  }

  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @Get('settings')
  listSettings() {
    return this.settings.list();
  }

  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @Patch('settings/:key')
  async updateSetting(@Param('key') key: string, @Body() dto: UpdateSettingDto, @CurrentUser() user: AuthUser) {
    await this.assertWhatsappReady(key, dto.value);
    const row = await this.settings.update(key, dto.value, user.id, dto.description, dto.isPublic);
    await this.audit.log({ actorId: user.id, action: 'setting.update', entityType: 'AppSetting', entityId: key, metadata: { value: dto.value as Prisma.InputJsonValue } });
    return row;
  }

  /** Vérification du numéro par WhatsApp : configuration, adresse à déclarer chez Meta, derniers échanges. */
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @Get('whatsapp/status')
  async whatsappStatus(@Req() req: Request) {
    const [mode, enabled, verified, unverified] = await Promise.all([
      this.whatsapp.mode(),
      this.settings.bool('account.phoneVerification'),
      this.prisma.user.count({ where: { phoneVerifiedAt: { not: null }, status: 'ACTIVE' } }),
      this.prisma.user.count({ where: { phoneVerifiedAt: null, status: 'ACTIVE' } }),
    ]);
    // chemin de cette route, privé de sa fin : on retrouve le préfixe de l'API sans le recopier ici
    const base = `${req.protocol}://${req.get('host')}${req.originalUrl.replace(/\/admin\/whatsapp\/status.*$/, '')}`;
    return {
      enabled,
      mode,
      missing: { user_sends: this.whatsapp.missing('user_sends'), business_sends: this.whatsapp.missing('business_sends') },
      businessNumber: this.whatsapp.businessNumber ? `+${this.whatsapp.businessNumber}` : null,
      webhookUrl: `${base}/whatsapp/webhook`,
      lastWebhookAt: this.whatsapp.lastWebhookAt,
      lastError: this.whatsapp.lastError,
      users: { verified, unverified },
    };
  }

  /** La vérification ne peut être activée que si WhatsApp est réellement configuré. */
  private async assertWhatsappReady(key: string, value: unknown): Promise<void> {
    if (key !== 'account.phoneVerification' && key !== 'account.phoneVerificationMode') return;
    if (key === 'account.phoneVerificationMode' && value !== 'user_sends' && value !== 'business_sends') throw E.badRequest('errors.common.validation');
    const enabled = key === 'account.phoneVerification' ? Boolean(value) : await this.settings.bool('account.phoneVerification');
    if (!enabled) return;
    const mode = key === 'account.phoneVerificationMode' ? (value as 'user_sends' | 'business_sends') : await this.whatsapp.mode();
    const missing = this.whatsapp.missing(mode);
    if (missing.length) throw E.badRequest('errors.admin.whatsappNotConfigured', { missing: missing.join(', ') });
  }

  /** Diagnostic : les e-mails partent-ils ? (« force » revérifie les identifiants) */
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @Get('mail/status')
  mailStatus(@Query('force') force?: string) {
    return this.mail.status(force === 'true');
  }

  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('mail/test')
  async mailTest(@Body() dto: MailTestDto, @CurrentUser() user: AuthUser, @ReqLang() lang: Lang) {
    const to = dto.to ?? (await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true } })).email;
    const result = await this.mail.send(to, this.i18n.t('mail.test.subject', lang), this.i18n.t('mail.test.body', lang), lang, { kind: 'notice' });
    await this.audit.log({ actorId: user.id, action: 'mail.test', entityType: 'Mail', metadata: { to, ok: result.ok } });
    return { ...result, to };
  }

  @RequirePermissions(PERMISSIONS.AUDIT_VIEW)
  @Get('audit-logs')
  async auditLogs(@Query() q: AuditQueryDto) {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.action ? { action: { startsWith: q.action } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        include: { actor: { select: { id: true, displayName: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        ...skipTake(q),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginate(rows, total, q.page, q.limit);
  }
}

@ApiTags('Admin — Utilisateurs')
@ApiBearerAuth()
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @RequirePermissions(PERMISSIONS.USERS_VIEW)
  @Get()
  list(@Query() q: AdminUsersDto) {
    return this.users.list(q);
  }

  @RequirePermissions(PERMISSIONS.USERS_VIEW, PERMISSIONS.USERS_VERIFY_IDENTITY)
  @Get('identity/queue')
  identityQueue(@Query() q: VerificationQueueDto) {
    return this.users.identityQueue(q.page, q.limit, q.status);
  }

  @RequirePermissions(PERMISSIONS.USERS_VERIFY_IDENTITY)
  @Get('identity/:docId/:side')
  async identityFile(@Param('docId') docId: string, @Param('side') side: 'front' | 'back' | 'selfie', @Res() res: Response) {
    const buffer = await this.users.identityFile(docId, side);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @RequirePermissions(PERMISSIONS.USERS_VERIFY_IDENTITY)
  @Post('identity/:docId/decision')
  identityDecision(@CurrentUser() user: AuthUser, @Param('docId') docId: string, @Body() dto: IdentityDecisionDto) {
    return this.users.identityDecision(user, docId, dto.status, dto.reason, dto.checklist);
  }

  @RequirePermissions(PERMISSIONS.USERS_VIEW)
  @Get(':id')
  detail(@Param('id') id: string) {
    return this.users.detail(id);
  }

  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AdminUpdateUserDto) {
    return this.users.update(user, id, dto);
  }

  @RequirePermissions(PERMISSIONS.USERS_SUSPEND)
  @Post(':id/suspend')
  suspend(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SuspendUserDto) {
    return this.users.suspend(user, id, dto.reason, dto.until);
  }

  @RequirePermissions(PERMISSIONS.USERS_SUSPEND)
  @Post(':id/reactivate')
  reactivate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.reactivate(user, id);
  }

  @RequirePermissions(PERMISSIONS.USERS_BAN)
  @Post(':id/ban')
  ban(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: BanUserDto) {
    return this.users.ban(user, id, dto.reason);
  }

  @RequirePermissions(PERMISSIONS.USERS_SUSPEND)
  @Post(':id/revoke-sessions')
  revokeSessions(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.revokeSessions(user, id);
  }

  @RequirePermissions(PERMISSIONS.USERS_ROLES)
  @Put(':id/roles')
  roles(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SetRolesDto) {
    return this.users.setRoles(user, id, dto.roles);
  }

  @RequirePermissions(PERMISSIONS.USERS_DELETE)
  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.remove(user, id);
  }
}

@ApiTags('Admin — Rôles & permissions')
@ApiBearerAuth()
@Controller('admin/roles')
export class AdminRolesController {
  constructor(
    private readonly roles: RolesService,
    private readonly audit: AuditService,
  ) {}

  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @Get()
  list() {
    return this.roles.list();
  }

  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @Get('permissions')
  permissions() {
    return this.roles.permissions();
  }

  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @Put()
  async upsert(@Body() dto: UpsertRoleDto, @CurrentUser() user: AuthUser) {
    const role = await this.roles.upsert(dto, user);
    await this.audit.log({ actorId: user.id, action: 'role.upsert', entityType: 'Role', entityId: role?.id, metadata: { ...dto } });
    return role;
  }

  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    const res = await this.roles.remove(id);
    await this.audit.log({ actorId: user.id, action: 'role.delete', entityType: 'Role', entityId: id });
    return res;
  }
}
