import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { CurrentUser, Public, ReqLang, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser, Lang } from '../common/types';
import { DiasporaService } from './diaspora.service';
import { PacksService } from './packs.service';
import { PackStatusDto, PayoutAccountDto, UpdatePackDto } from './packs.dto';

class EstimateDto {
  @IsString() listingId: string;
  @IsString() @Length(2, 2) payer: string;
  @IsOptional() @IsIn(['PURCHASE', 'RENTAL', 'RESERVATION']) kind?: 'PURCHASE' | 'RENTAL' | 'RESERVATION';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(120) periods?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) quantity?: number;
}

@ApiTags('Pack pays')
@Controller('packs')
export class PacksController {
  constructor(private readonly packs: PacksService) {}

  /** Pays depuis lesquels on peut payer (France, USA…), avec leurs moyens de paiement. */
  @Public()
  @Get('payer-countries')
  payerCountries(@ReqLang() lang: Lang) {
    return this.packs.payFromCountries(lang);
  }

  @Public()
  @Get(':code')
  info(@Param('code') code: string, @ReqLang() lang: Lang) {
    return this.packs.publicInfo(code, lang);
  }
}

@ApiTags('Paiement diaspora')
@ApiBearerAuth()
@Controller('diaspora')
export class DiasporaController {
  constructor(private readonly diaspora: DiasporaService) {}

  /** Prix converti dans la monnaie du payeur, par moyen de paiement (carte, mobile money, virement). */
  @Get('estimate')
  estimate(@Query() q: EstimateDto) {
    return this.diaspora.estimateForListing(q.listingId, q.payer.toUpperCase(), q.kind ?? 'PURCHASE', q.periods ?? 1, q.quantity ?? 1);
  }

  /** Moyens de paiement d'une commande acceptée, avec le prix exact. */
  @Get('orders/:id/options')
  options(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.diaspora.orderOptions(user, id);
  }
}

@ApiTags('Comptes de versement')
@ApiBearerAuth()
@Controller('payout-accounts')
export class PayoutAccountsController {
  constructor(private readonly diaspora: DiasporaService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.diaspora.listPayoutAccounts(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: PayoutAccountDto) {
    return this.diaspora.createPayoutAccount(user.id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: PayoutAccountDto) {
    return this.diaspora.updatePayoutAccount(user.id, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.diaspora.deletePayoutAccount(user.id, id);
  }
}

@ApiTags('Admin — Packs pays')
@ApiBearerAuth()
@Controller('admin/packs')
export class PacksAdminController {
  constructor(private readonly packs: PacksService) {}

  @RequirePermissions(PERMISSIONS.GEO_MANAGE)
  @Get()
  list(@ReqLang() lang: Lang) {
    return this.packs.adminList(lang);
  }

  @RequirePermissions(PERMISSIONS.GEO_MANAGE)
  @Get(':code')
  one(@Param('code') code: string, @ReqLang() lang: Lang) {
    return this.packs.adminOne(code, lang);
  }

  @RequirePermissions(PERMISSIONS.GEO_MANAGE)
  @Patch(':code')
  update(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: UpdatePackDto) {
    return this.packs.adminUpdate(user, code, dto);
  }

  @RequirePermissions(PERMISSIONS.GEO_MANAGE)
  @Post(':code/status')
  status(@CurrentUser() user: AuthUser, @Param('code') code: string, @Body() dto: PackStatusDto) {
    return this.packs.adminSetStatus(user, code, dto);
  }
}
