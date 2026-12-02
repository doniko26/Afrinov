import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AccountType, ItemCondition, ListingStatus, ListingType, PriceUnit } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

const toBool = ({ value }: { value: unknown }) =>
  value === undefined ? undefined : value === true || value === 'true' || value === '1';

export class CreateListingDto {
  @ApiProperty() @IsString() categoryId: string;
  @ApiProperty({ enum: ListingType }) @IsEnum(ListingType) type: ListingType;
  @ApiProperty() @IsString() @Length(5, 120) title: string;
  @ApiProperty() @IsString() @Length(20, 6000) description: string;

  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) priceAmount?: number;
  @ApiPropertyOptional({ example: 'GNF' }) @IsOptional() @IsString() @Length(3, 3) currencyCode?: string;
  @ApiPropertyOptional({ enum: PriceUnit }) @IsOptional() @IsEnum(PriceUnit) priceUnit?: PriceUnit;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isNegotiable?: boolean;
  @ApiPropertyOptional({ enum: ItemCondition }) @IsOptional() @IsEnum(ItemCondition) condition?: ItemCondition;

  @ApiPropertyOptional({ description: 'Attributs dynamiques de la catégorie', example: { surface: 120, rooms: 4, furnished: true } })
  @IsOptional()
  @IsObject()
  attributes?: Record<string, unknown>;

  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(100000) quantity?: number;
  @ApiProperty() @IsString() cityId: string;
  @ApiPropertyOptional({ description: 'Quartier' }) @IsOptional() @IsString() @MaxLength(100) neighborhood?: string;
  @ApiPropertyOptional({ description: 'Point de repère' }) @IsOptional() @IsString() @MaxLength(160) landmark?: string;
  @ApiPropertyOptional() @IsOptional() @IsLatitude() latitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsLongitude() longitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) contactPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() showPhone?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() allowMessages?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() deliveryAvailable?: boolean;
}

export class UpdateListingDto {
  @ApiPropertyOptional() @IsOptional() @IsString() categoryId?: string;
  @ApiPropertyOptional({ enum: ListingType }) @IsOptional() @IsEnum(ListingType) type?: ListingType;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(5, 120) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(20, 6000) description?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) priceAmount?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) currencyCode?: string;
  @ApiPropertyOptional({ enum: PriceUnit }) @IsOptional() @IsEnum(PriceUnit) priceUnit?: PriceUnit;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isNegotiable?: boolean;
  @ApiPropertyOptional({ enum: ItemCondition }) @IsOptional() @IsEnum(ItemCondition) condition?: ItemCondition;
  @ApiPropertyOptional() @IsOptional() @IsObject() attributes?: Record<string, unknown>;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(100000) quantity?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) neighborhood?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) landmark?: string;
  @ApiPropertyOptional() @IsOptional() @IsLatitude() latitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsLongitude() longitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) contactPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() showPhone?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() allowMessages?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() deliveryAvailable?: boolean;
}

export const SORTS = ['recent', 'price_asc', 'price_desc', 'popular', 'nearest'] as const;
export type ListingSort = (typeof SORTS)[number];

export class SearchListingsDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Texte libre' }) @IsOptional() @IsString() @MaxLength(120) q?: string;
  @ApiPropertyOptional({ description: 'Slug ou id de catégorie (inclut les sous-catégories)' }) @IsOptional() @IsString() category?: string;
  @ApiPropertyOptional({ enum: ListingType }) @IsOptional() @IsEnum(ListingType) type?: ListingType;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() regionId?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) minPrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) maxPrice?: number;
  @ApiPropertyOptional({ description: 'Devise des bornes de prix (défaut : en-tête x-currency)' })
  @IsOptional()
  @IsString()
  @Length(3, 3)
  priceCurrency?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsLatitude() lat?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsLongitude() lng?: number;
  @ApiPropertyOptional({ default: 25 }) @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(500) radiusKm?: number;
  @ApiPropertyOptional({
    description: 'Filtres d\'attributs en JSON : {"rooms":{"min":2},"fuel":["diesel"],"furnished":true}',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  filters?: string;
  @ApiPropertyOptional({ enum: ItemCondition, isArray: true })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.split(',') : value))
  @IsArray()
  @IsEnum(ItemCondition, { each: true })
  condition?: ItemCondition[];
  @ApiPropertyOptional({ enum: AccountType }) @IsOptional() @IsEnum(AccountType) sellerType?: AccountType;
  @ApiPropertyOptional() @IsOptional() @Transform(toBool) @IsBoolean() deliveryAvailable?: boolean;
  @ApiPropertyOptional() @IsOptional() @Transform(toBool) @IsBoolean() urgent?: boolean;
  @ApiPropertyOptional() @IsOptional() @Transform(toBool) @IsBoolean() negotiable?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() sellerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() shopId?: string;
  @ApiPropertyOptional({ enum: SORTS, default: 'recent' }) @IsOptional() @IsIn(SORTS as unknown as string[]) sort?: ListingSort;
}

export class MyListingsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ListingStatus }) @IsOptional() @IsEnum(ListingStatus) status?: ListingStatus;
}

export class ImageUploadDto {
  @ApiPropertyOptional({
    description: 'Étiquettes de pièces dans l\'ordre des fichiers (JSON ["living_room","bedroom"] ou "living_room,bedroom")',
  })
  @IsOptional()
  @IsString()
  roomLabels?: string;
}

export class UpdateImageDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) roomLabel?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(140) caption?: string | null;
}

export class ReorderImagesDto {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) imageIds: string[];
}

export class ModerationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class AdminListingsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ListingStatus }) @IsOptional() @IsEnum(ListingStatus) status?: ListingStatus;
  @ApiPropertyOptional() @IsOptional() @Transform(toBool) @IsBoolean() flagged?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() q?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() sellerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
}

export class SavedSearchDto {
  @ApiProperty() @IsString() @Length(1, 80) name: string;
  @ApiProperty({ description: 'Mêmes champs que la recherche' }) @IsObject() query: Record<string, unknown>;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() notify?: boolean;
}

export class UpdateSavedSearchDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 80) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsObject() query?: Record<string, unknown>;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() notify?: boolean;
}
