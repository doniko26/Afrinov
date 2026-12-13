import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProAvailability, ProPriceUnit, ProProfileStatus, ProUrgency } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

const bool = ({ value }: { value: unknown }) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value);

// ------------------------------------------------------------------ fiche
export class ProExperienceDto {
  @ApiProperty({ example: 'Plombier chef de chantier' }) @IsString() @Length(2, 120) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) company?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(600) description?: string;
  @ApiProperty() @IsInt() @Min(1960) @Max(2100) startYear: number;
  @ApiPropertyOptional({ description: 'Vide = poste actuel' }) @IsOptional() @IsInt() @Min(1960) @Max(2100) endYear?: number;
}

export class ProCertificationDto {
  @ApiProperty({ example: 'CAP Électricité' }) @IsString() @Length(2, 120) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) issuer?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1960) @Max(2100) year?: number;
}

export class UpsertProProfileDto {
  @ApiProperty() @IsString() @Length(1, 40) primaryTradeId: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(4) @IsString({ each: true }) extraTradeIds?: string[];
  @ApiProperty({ example: 'Plombier sanitaire — dépannage 7j/7' }) @IsString() @Length(8, 120) headline: string;
  @ApiProperty() @IsString() @Length(20, 2000) about: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) businessName?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(60) yearsExperience?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(200) teamSize?: number;
  @ApiProperty() @IsString() @Length(2, 2) countryCode: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 40) cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) neighborhood?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(500) serviceRadiusKm?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() travels?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() emergency?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() ownTools?: boolean;
  @ApiPropertyOptional({ description: 'Tarif « à partir de »' }) @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) priceFrom?: number;
  @ApiPropertyOptional({ enum: ProPriceUnit }) @IsOptional() @IsEnum(ProPriceUnit) priceUnit?: ProPriceUnit;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) currencyCode?: string;
  @ApiPropertyOptional({ enum: ProAvailability }) @IsOptional() @IsEnum(ProAvailability) availability?: ProAvailability;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) availabilityNote?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(8) @IsString({ each: true }) languages?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) skills?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) services?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) whatsapp?: string;
  @ApiPropertyOptional({ type: [ProExperienceDto] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ProExperienceDto) experiences?: ProExperienceDto[];
  @ApiPropertyOptional({ type: [ProCertificationDto] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => ProCertificationDto) certifications?: ProCertificationDto[];
}

export class SetAvailabilityDto {
  @ApiProperty({ enum: ProAvailability }) @IsEnum(ProAvailability) availability: ProAvailability;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) availabilityNote?: string;
}

export class PhotoCaptionDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) caption?: string;
}

export class BioAssistDto {
  @ApiProperty() @IsString() @Length(1, 40) tradeId: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(60) yearsExperience?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 40) cityId?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) skills?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) services?: string[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() travels?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() emergency?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() ownTools?: boolean;
}

// ------------------------------------------------------------------ annuaire
export const PRO_SORTS = ['relevance', 'rating', 'experience', 'recent', 'responsive', 'price'] as const;

export class ListProsDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Identifiant d\'un métier OU d\'un groupe de métiers' }) @IsOptional() @IsString() tradeId?: string;
  @ApiPropertyOptional({ description: 'Clé du métier (plombier, macon…)' }) @IsOptional() @IsString() tradeKey?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) q?: string;
  @ApiPropertyOptional({ enum: ProAvailability }) @IsOptional() @IsEnum(ProAvailability) availability?: ProAvailability;
  @ApiPropertyOptional() @IsOptional() @Transform(bool) @IsBoolean() emergency?: boolean;
  @ApiPropertyOptional() @IsOptional() @Transform(bool) @IsBoolean() verifiedOnly?: boolean;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(5) minRating?: number;
  @ApiPropertyOptional({ enum: PRO_SORTS }) @IsOptional() @IsIn(PRO_SORTS as unknown as string[]) sort?: (typeof PRO_SORTS)[number];
}

// ------------------------------------------------------------------ demandes (client)
export class CreateProRequestDto {
  @ApiProperty() @IsString() @Length(1, 40) tradeId: string;
  @ApiProperty({ example: 'Fuite sous l\'évier de la cuisine' }) @IsString() @Length(5, 120) title: string;
  @ApiProperty() @IsString() @Length(10, 2000) description: string;
  @ApiPropertyOptional({ enum: ProUrgency }) @IsOptional() @IsEnum(ProUrgency) urgency?: ProUrgency;
  @ApiProperty() @IsString() @Length(2, 2) countryCode: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 40) cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) neighborhood?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) budgetMax?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) currencyCode?: string;
  @ApiPropertyOptional({ type: [String], description: 'Photos envoyées via POST /pros/requests/photos' }) @IsOptional() @IsArray() @ArrayMaxSize(4) @IsString({ each: true }) photoUrls?: string[];
  @ApiProperty({ type: [String], description: 'Fiches (ProProfile.id) à contacter en même temps' }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsString({ each: true }) profileIds: string[];
}

export class AddTargetsDto {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsString({ each: true }) profileIds: string[];
}

export class HireDto {
  @ApiProperty({ description: 'Identifiant de la ligne (ProRequestTarget) retenue' }) @IsString() targetId: string;
}

export class ListMyRequestsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['active', 'done'] }) @IsOptional() @IsIn(['active', 'done']) scope?: 'active' | 'done';
}

// ------------------------------------------------------------------ boîte de réception (artisan)
export class ListInboxDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['new', 'active', 'done'] }) @IsOptional() @IsIn(['new', 'active', 'done']) scope?: 'new' | 'active' | 'done';
}

export const RESPONSE_ACTIONS = ['ACCEPT', 'QUOTE', 'DECLINE'] as const;
export class RespondDto {
  @ApiProperty({ enum: RESPONSE_ACTIONS }) @IsIn(RESPONSE_ACTIONS as unknown as string[]) action: (typeof RESPONSE_ACTIONS)[number];
  @ApiPropertyOptional({ description: 'Message au client (obligatoire pour accepter ou chiffrer)' }) @IsOptional() @IsString() @MaxLength(1000) message?: string;
  @ApiPropertyOptional({ description: 'Montant du devis (action QUOTE)' }) @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) quoteAmount?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) quoteCurrency?: string;
}

// ------------------------------------------------------------------ administration
export class AdminListProsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ProProfileStatus }) @IsOptional() @IsEnum(ProProfileStatus) status?: ProProfileStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() tradeId?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(bool) @IsBoolean() flagged?: boolean;
}

export class ReasonDto {
  @ApiProperty() @IsString() @Length(3, 300) reason: string;
}

export class FeatureDto {
  @ApiProperty({ description: '0 = retirer la mise en avant' }) @IsInt() @Min(0) @Max(365) days: number;
}

export class I18nTextDto {
  @ApiProperty() @IsString() @Length(1, 80) fr: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) en?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) pt?: string;
}

export class I18nListDto {
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) fr?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) en?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) pt?: string[];
}

export class CreateTradeDto {
  @ApiProperty({ example: 'plombier' }) @IsString() @Length(2, 40) key: string;
  @ApiPropertyOptional({ description: 'Groupe parent (Bâtiment…) ; vide = c\'est un groupe' }) @IsOptional() @IsString() parentId?: string;
  @ApiProperty({ type: I18nTextDto }) @ValidateNested() @Type(() => I18nTextDto) name: I18nTextDto;
  @ApiPropertyOptional({ example: 'pipe-wrench' }) @IsOptional() @IsString() @MaxLength(40) icon?: string;
  @ApiPropertyOptional({ type: I18nListDto }) @IsOptional() @ValidateNested() @Type(() => I18nListDto) suggestedSkills?: I18nListDto;
  @ApiPropertyOptional({ type: I18nListDto }) @IsOptional() @ValidateNested() @Type(() => I18nListDto) suggestedServices?: I18nListDto;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateTradeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() parentId?: string;
  @ApiPropertyOptional({ type: I18nTextDto }) @IsOptional() @ValidateNested() @Type(() => I18nTextDto) name?: I18nTextDto;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) icon?: string;
  @ApiPropertyOptional({ type: I18nListDto }) @IsOptional() @ValidateNested() @Type(() => I18nListDto) suggestedSkills?: I18nListDto;
  @ApiPropertyOptional({ type: I18nListDto }) @IsOptional() @ValidateNested() @Type(() => I18nListDto) suggestedServices?: I18nListDto;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}
