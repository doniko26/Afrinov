import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { GrowthService } from './growth.service';
import { CodeDto, QuoteDto, UpsertPromoCodeDto } from './growth.dto';

@ApiTags('Croissance')
@ApiBearerAuth()
@Controller('me')
export class GrowthController {
  constructor(private readonly growth: GrowthService) {}

  @Get('referral')
  referral(@CurrentUser() user: AuthUser) {
    return this.growth.myReferral(user.id);
  }

  @Post('referral/apply')
  apply(@CurrentUser() user: AuthUser, @Body() dto: CodeDto) {
    return this.growth.applyReferral(user.id, dto.code);
  }

  @Post('promo/quote')
  quote(@CurrentUser() user: AuthUser, @Body() dto: QuoteDto) {
    return this.growth.quote(user.id, dto.code, dto.amount, dto.currencyCode.toUpperCase());
  }

  @Post('promo/redeem')
  redeem(@CurrentUser() user: AuthUser, @Body() dto: CodeDto) {
    return this.growth.redeemCredits(user.id, dto.code);
  }
}

@ApiTags('Admin — Codes promo')
@ApiBearerAuth()
@Controller('admin/promo-codes')
export class PromoAdminController {
  constructor(private readonly growth: GrowthService) {}

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Get()
  list() {
    return this.growth.adminCodes();
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Put()
  upsert(@CurrentUser() user: AuthUser, @Body() dto: UpsertPromoCodeDto) {
    return this.growth.upsertCode(user, dto);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.growth.removeCode(user, id);
  }
}
