import { ApiPropertyOptional } from '@nestjs/swagger';
import { Locale } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUrl, Length, MaxLength } from 'class-validator';

export class UpdateMeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 40) displayName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) firstName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) lastName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) bio?: string;
  @ApiPropertyOptional({ enum: Locale }) @IsOptional() @IsEnum(Locale) locale?: Locale;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) preferredCurrencyCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() showPhone?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) whatsappNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) jobTitle?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) addressLine?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) neighborhood?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
}

/** Pays du compte : premier choix, ou déménagement (avec un numéro du nouveau pays). */
export class ChangeCountryDto {
  @ApiPropertyOptional({ example: 'SN' }) @IsString() @Length(2, 2) countryCode: string;
  @ApiPropertyOptional({ example: '+221770000000' }) @IsString() @MaxLength(30) phone: string;
}

export class UpsertShopDto {
  @ApiPropertyOptional() @IsString() @Length(2, 60) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @ApiPropertyOptional({ description: 'RCCM, NINEA, IFU…' }) @IsOptional() @IsString() @MaxLength(60) legalId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUrl() website?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) address?: string;
}

export class IdentityDto {
  @ApiPropertyOptional({ example: 'ID_CARD' })
  @IsString()
  @MaxLength(30)
  documentType: string;

  @ApiPropertyOptional({ description: 'Code du jour écrit sur la feuille tenue lors du selfie' })
  @IsOptional()
  @IsString()
  @MaxLength(8)
  challengeCode?: string;
}
