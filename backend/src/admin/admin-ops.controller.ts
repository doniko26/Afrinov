import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { PERMISSIONS, type PermissionKey } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { E } from '../common/errors';
import { AuditService } from '../audit/audit.service';
import { EXPORT_KINDS, ExportsService, type ExportKind } from './exports.service';
import { SystemService } from './system.service';

/** Permission requise selon les données exportées. */
const EXPORT_PERMISSION: Record<ExportKind, PermissionKey> = {
  users: PERMISSIONS.USERS_VIEW,
  listings: PERMISSIONS.LISTINGS_VIEW_ALL,
  orders: PERMISSIONS.ORDERS_VIEW_ALL,
  rentals: PERMISSIONS.ORDERS_VIEW_ALL,
};

@ApiTags('Admin — Exploitation')
@ApiBearerAuth()
@Controller('admin')
export class AdminOpsController {
  constructor(
    private readonly system: SystemService,
    private readonly exports: ExportsService,
    private readonly audit: AuditService,
  ) {}

  /** Supervision : base, mémoire, files d'attente, erreurs des dernières 24 h, alertes. */
  @RequirePermissions(PERMISSIONS.DASHBOARD_VIEW)
  @Get('system')
  status() {
    return this.system.status();
  }

  /** Export CSV (Excel) — tracé dans le journal d'audit. */
  @RequirePermissions(PERMISSIONS.DASHBOARD_VIEW)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Get('exports/:kind')
  async export(@Param('kind') kind: string, @Query('from') from: string | undefined, @Query('to') to: string | undefined, @CurrentUser() user: AuthUser, @Res() res: Response) {
    if (!(EXPORT_KINDS as readonly string[]).includes(kind)) throw E.notFound('errors.common.notFound');
    const k = kind as ExportKind;
    // la permission dépend de la donnée exportée
    if (!user.permissions?.includes(EXPORT_PERMISSION[k])) throw E.forbidden('errors.common.forbidden');
    const { csv, rows } = await this.exports.build(k, from, to);
    await this.audit.log({ actorId: user.id, action: `export.${k}`, entityType: 'Export', metadata: { rows, from: from ?? null, to: to ?? null } });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="occaz-market-${k}-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(csv);
  }
}
