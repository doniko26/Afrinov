import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsNumber, IsObject, IsOptional, IsPositive, IsString, Length, Max, Min } from 'class-validator';
import { CurrentUser, Public, ReqLang, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser, Lang } from '../common/types';
import { AuditService } from '../audit/audit.service';
import { CurrenciesService } from './currencies.service';

class UpsertCurrencyDto {
  @IsObject() name: Record<string, string>;
  @IsString() @Length(1, 8) symbol: string;
  @IsInt() @Min(0) @Max(4) decimals: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class SetRateDto {
  @IsNumber() @IsPositive() rate: number;
  @IsOptional() @IsString() source?: string;
}

@ApiTags('Devises')
@Controller('currencies')
export class CurrenciesController {
  constructor(private readonly currencies: CurrenciesService) {}

  @Public()
  @Get()
  list(@ReqLang() lang: Lang) {
    return this.currencies.list(lang);
  }

  @Public()
  @Get('rates')
  rates() {
    return this.currencies.rateTable();
  }
}

@ApiTags('Admin — Devises')
@ApiBearerAuth()
@Controller('admin/currencies')
export class CurrenciesAdminController {
  constructor(
    private readonly currencies: CurrenciesService,
    private readonly audit: AuditService,
  ) {}

  @RequirePermissions(PERMISSIONS.CURRENCIES_MANAGE)
  @Get()
  list() {
    return this.currencies.adminList();
  }

  @RequirePermissions(PERMISSIONS.CURRENCIES_MANAGE)
  @Put(':code')
  async upsert(@Param('code') code: string, @Body() dto: UpsertCurrencyDto, @CurrentUser() user: AuthUser) {
    const row = await this.currencies.upsertCurrency({ code: code.toUpperCase(), ...dto });
    await this.audit.log({ actorId: user.id, action: 'currency.upsert', entityType: 'Currency', entityId: row.code });
    return row;
  }

  @RequirePermissions(PERMISSIONS.CURRENCIES_MANAGE)
  @Put(':code/rate')
  async setRate(@Param('code') code: string, @Body() dto: SetRateDto, @CurrentUser() user: AuthUser) {
    const row = await this.currencies.setRate(code.toUpperCase(), dto.rate, dto.source);
    await this.audit.log({ actorId: user.id, action: 'currency.rate', entityType: 'ExchangeRate', entityId: row.id, metadata: { code, rate: dto.rate } });
    return row;
  }
}
