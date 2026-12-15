import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser, Public, RequirePermissions, SkipPhoneCheck } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { PaymentsService } from './payments.service';
import { AdminPayinsDto, ConfirmTransferDto, DeclareTransferDto, RejectTransferDto } from './payments.dto';

@ApiTags('Paiement en ligne')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Notification de CinetPay : on ne lit que l'identifiant, l'état est toujours revérifié auprès de CinetPay. */
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @Post('webhook/cinetpay')
  async webhook(@Body() body: Record<string, unknown> | undefined) {
    const tx = String(body?.cpm_trans_id ?? body?.transaction_id ?? '');
    if (/^[A-Z0-9]{8,40}$/.test(tx)) await this.payments.verifyByTransaction(tx);
    return { ok: true };
  }

  /** Notification de Stripe : on ne lit que notre identifiant, l'état est relu via l'API Stripe. */
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  @Post('webhook/stripe')
  async stripeWebhook(@Body() body: { data?: { object?: { client_reference_id?: unknown } } } | undefined) {
    const tx = String(body?.data?.object?.client_reference_id ?? '');
    if (/^[A-Z0-9]{8,40}$/.test(tx)) await this.payments.verifyByTransaction(tx);
    return { received: true };
  }

  /** CinetPay vérifie parfois l'URL de notification avec un GET. */
  @Public()
  @Get('webhook/cinetpay')
  ping() {
    return { ok: true };
  }

  /** Page de retour après le paiement : vérifie l'état puis rouvre l'application sur l'écran du résultat. */
  @Public()
  @Get('return')
  async back(@Query('tx') tx: string | undefined, @Res() res: Response) {
    const found = /^[A-Z0-9]{8,40}$/.test(tx ?? '') ? await this.payments.verifyByTransaction(tx!) : null;
    const target = found ? `ardo://payment/${found.id}` : 'ardo://notifications';
    const ok = found?.status === 'PAID';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Occa’Z Market</title><meta http-equiv="refresh" content="1;url=${target}"></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#EEF2F8;font-family:Segoe UI,Roboto,Arial,sans-serif;text-align:center">
<div style="max-width:340px;padding:32px;background:#fff;border-radius:20px;box-shadow:0 8px 30px rgba(23,48,107,.12)">
<div style="font-size:44px">${ok ? '✅' : '⏳'}</div>
<div style="font-size:22px;font-weight:800;color:#17306B;margin:8px 0">${ok ? 'Paiement confirmé' : 'Paiement en cours de vérification'}</div>
<p style="color:#374151;line-height:1.6">Retour vers l'application Occa’Z Market…</p>
<a href="${target}" style="display:inline-block;padding:13px 24px;background:#17306B;color:#fff;border-radius:12px;text-decoration:none;font-weight:700">Ouvrir Occa’Z Market</a></div>
<script>setTimeout(function(){location.href=${JSON.stringify(target)}},50)</script></body></html>`);
  }

  @ApiBearerAuth()
  @Post(':id/declare')
  @SkipPhoneCheck()
  declare(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DeclareTransferDto) {
    return this.payments.declareTransfer(user.id, id, dto.proofRef);
  }

  @ApiBearerAuth()
  @Get(':id')
  status(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.payments.status(user.id, id);
  }
}

@ApiTags('Admin — Paiements en ligne')
@ApiBearerAuth()
@Controller('admin/payins')
export class PaymentsAdminController {
  constructor(private readonly payments: PaymentsService) {}

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Get()
  list(@Query() q: AdminPayinsDto) {
    return this.payments.adminList(q);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post(':id/confirm-transfer')
  confirm(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ConfirmTransferDto) {
    return this.payments.adminConfirmTransfer(user, id, dto.receivedAmount);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post(':id/reject-transfer')
  reject(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RejectTransferDto) {
    return this.payments.adminRejectTransfer(user, id, dto.reason);
  }
}
