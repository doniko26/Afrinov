import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, ReqCurrency, ReqLang, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser, Lang } from '../common/types';
import { PromotionsService } from './promotions.service';
import { AdminPromotionsDto, RequestPromotionDto, UpsertPlanDto } from './dto/promotions.dto';

@ApiTags('Mise en avant')
@Controller()
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Public()
  @Get('promotions/plans')
  plans(@ReqLang() lang: Lang, @ReqCurrency() currency?: string) {
    return this.promotions.plans(lang, currency);
  }

  @ApiBearerAuth()
  @Post('listings/:id/promotions')
  request(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RequestPromotionDto) {
    return this.promotions.request(user, id, dto);
  }

  @ApiBearerAuth()
  @Get('me/promotions')
  mine(@CurrentUser() user: AuthUser) {
    return this.promotions.mine(user.id);
  }
}

@ApiTags('Admin — Mise en avant')
@ApiBearerAuth()
@Controller('admin/promotions')
export class PromotionsAdminController {
  constructor(private readonly promotions: PromotionsService) {}

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Get('plans')
  plans() {
    return this.promotions.adminPlans();
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Put('plans')
  upsertPlan(@Body() dto: UpsertPlanDto) {
    return this.promotions.upsertPlan(dto);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Get()
  list(@Query() q: AdminPromotionsDto) {
    return this.promotions.adminList(q);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post(':id/activate')
  activate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.promotions.activate(user, id);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post(':id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.promotions.cancel(user, id);
  }
}
