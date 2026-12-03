import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, ReqCurrency, ReqLang, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import { E } from '../common/errors';
import type { AuthUser, Lang } from '../common/types';
import { BillingService, PaymentKind } from './billing.service';
import { AdminPaymentsDto, SubscribeDto, UpsertSubscriptionPlanDto } from './billing.dto';

@ApiTags('Abonnements & monétisation')
@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  /** Gratuit ou payant ? + numéros Mobile Money de réception. */
  @Public()
  @Get('billing/config')
  config() {
    return this.billing.config();
  }

  @Public()
  @Get('billing/plans')
  plans(@ReqLang() lang: Lang, @ReqCurrency() currency?: string) {
    return this.billing.plans(lang, currency);
  }

  @ApiBearerAuth()
  @Post('billing/subscribe')
  subscribe(@CurrentUser() user: AuthUser, @Body() dto: SubscribeDto) {
    return this.billing.subscribe(user, dto);
  }

  @ApiBearerAuth()
  @Post('billing/trial')
  trial(@CurrentUser() user: AuthUser) {
    return this.billing.startTrial(user);
  }

  @ApiBearerAuth()
  @Get('me/subscriptions')
  mine(@CurrentUser() user: AuthUser, @ReqLang() lang: Lang) {
    return this.billing.mySubscriptions(user.id, lang);
  }

  @ApiBearerAuth()
  @Get('me/entitlements')
  entitlements(@CurrentUser() user: AuthUser) {
    return this.billing.entitlements(user);
  }
}

@ApiTags('Admin — Monétisation')
@ApiBearerAuth()
@Controller('admin/billing')
export class BillingAdminController {
  constructor(private readonly billing: BillingService) {}

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Get('revenue')
  revenue() {
    return this.billing.revenue();
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Get('plans')
  plans() {
    return this.billing.adminPlans();
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Put('plans')
  upsertPlan(@Body() dto: UpsertSubscriptionPlanDto) {
    return this.billing.upsertPlan(dto);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Get('payments')
  payments(@Query() q: AdminPaymentsDto) {
    return this.billing.adminPayments(q);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post('payments/:kind/:id/validate')
  validate(@CurrentUser() user: AuthUser, @Param('kind') kind: string, @Param('id') id: string) {
    return this.billing.validatePayment(user, this.kind(kind), id);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post('payments/:kind/:id/reject')
  reject(@CurrentUser() user: AuthUser, @Param('kind') kind: string, @Param('id') id: string) {
    return this.billing.rejectPayment(user, this.kind(kind), id);
  }

  private kind(raw: string): PaymentKind {
    const k = raw.toUpperCase();
    if (k !== 'PROMOTION' && k !== 'SUBSCRIPTION') throw E.badRequest('errors.common.validation');
    return k;
  }
}
