import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Locale } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsObject, IsOptional, IsString, Length } from 'class-validator';
import { CurrentUser, Public, ReqLang, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser, Lang } from '../common/types';
import { AuditService } from '../audit/audit.service';
import { GeoService } from './geo.service';

class UpsertCountryDto {
  @IsObject() name: Record<string, string>;
  @IsString() dialCode: string;
  @IsOptional() @IsString() flag?: string;
  @IsString() @Length(3, 3) currencyCode: string;
  @IsOptional() @IsEnum(Locale) defaultLocale?: Locale;
  @IsOptional() @IsString() phoneRegex?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() sortOrder?: number;
}

class CreateCityDto {
  @IsString() @Length(2, 2) countryCode: string;
  @IsString() name: string;
  @IsOptional() @IsString() regionName?: string;
  @IsOptional() @IsNumber() latitude?: number;
  @IsOptional() @IsNumber() longitude?: number;
  @IsOptional() @IsInt() sortOrder?: number;
}

class UpdateCityDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsNumber() latitude?: number;
  @IsOptional() @IsNumber() longitude?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() sortOrder?: number;
}

@ApiTags('Géographie')
@Controller('geo')
export class GeoController {
  constructor(private readonly geo: GeoService) {}

  @Public()
  @Get('countries')
  countries(@ReqLang() lang: Lang, @Query('scope') scope?: string) {
    return this.geo.countries(lang, false, scope === 'residence' ? 'residence' : 'listing');
  }

  @Public()
  @Get('countries/:code/regions')
  regions(@Param('code') code: string) {
    return this.geo.regions(code);
  }

  @Public()
  @Get('countries/:code/cities')
  cities(@Param('code') code: string, @Query('q') q?: string, @Query('regionId') regionId?: string) {
    return this.geo.cities(code, q, regionId);
  }
}

@ApiTags('Admin — Géographie')
@ApiBearerAuth()
@Controller('admin/geo')
export class GeoAdminController {
  constructor(
    private readonly geo: GeoService,
    private readonly audit: AuditService,
  ) {}

  @RequirePermissions(PERMISSIONS.GEO_MANAGE)
  @Get('countries')
  countries(@ReqLang() lang: Lang) {
    return this.geo.countries(lang, true);
  }

  @RequirePermissions(PERMISSIONS.GEO_MANAGE)
  @Get('countries/:code/cities')
  cities(@Param('code') code: string, @Query('q') q?: string) {
    return this.geo.cities(code, q, undefined, true);
  }

  @RequirePermissions(PERMISSIONS.GEO_MANAGE)
  @Put('countries/:code')
  async upsertCountry(@Param('code') code: string, @Body() dto: UpsertCountryDto, @CurrentUser() user: AuthUser) {
    const row = await this.geo.upsertCountry(code, dto);
    await this.audit.log({ actorId: user.id, action: 'country.upsert', entityType: 'Country', entityId: row.code });
    return row;
  }

  @RequirePermissions(PERMISSIONS.GEO_MANAGE)
  @Post('cities')
  async createCity(@Body() dto: CreateCityDto, @CurrentUser() user: AuthUser) {
    const row = await this.geo.createCity(dto);
    await this.audit.log({ actorId: user.id, action: 'city.create', entityType: 'City', entityId: row.id });
    return row;
  }

  @RequirePermissions(PERMISSIONS.GEO_MANAGE)
  @Patch('cities/:id')
  async updateCity(@Param('id') id: string, @Body() dto: UpdateCityDto, @CurrentUser() user: AuthUser) {
    const row = await this.geo.updateCity(id, dto);
    await this.audit.log({ actorId: user.id, action: 'city.update', entityType: 'City', entityId: id, metadata: { ...dto } });
    return row;
  }
}
