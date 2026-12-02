import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AttributeType, ListingType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class AttributeOptionDto {
  @ApiProperty() @IsString() value: string;
  @ApiProperty({ example: { fr: 'Essence', en: 'Petrol', pt: 'Gasolina' } }) @IsObject() label: Record<string, string>;
}

export class CreateCategoryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() parentId?: string;
  @ApiProperty() @Matches(/^[a-z0-9-]{2,80}$/) slug: string;
  @ApiProperty({ example: { fr: 'Motos', en: 'Motorbikes', pt: 'Motos' } }) @IsObject() name: Record<string, string>;
  @ApiPropertyOptional() @IsOptional() @IsObject() description?: Record<string, string>;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) icon?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) color?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() imageUrl?: string;
  @ApiProperty({ enum: ListingType, isArray: true })
  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(ListingType, { each: true })
  listingTypes: ListingType[];
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) minImages?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() priceRequired?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() sortOrder?: number;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() parentId?: string | null;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[a-z0-9-]{2,80}$/) slug?: string;
  @ApiPropertyOptional() @IsOptional() @IsObject() name?: Record<string, string>;
  @ApiPropertyOptional() @IsOptional() @IsObject() description?: Record<string, string>;
  @ApiPropertyOptional() @IsOptional() @IsString() icon?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) color?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() imageUrl?: string;
  @ApiPropertyOptional({ enum: ListingType, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(ListingType, { each: true })
  listingTypes?: ListingType[];
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) minImages?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() priceRequired?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() sortOrder?: number;
}

export class UpsertAttributeDto {
  @ApiProperty() @Matches(/^[a-z][a-z0-9_]{1,40}$/) key: string;
  @ApiProperty() @IsObject() label: Record<string, string>;
  @ApiProperty({ enum: AttributeType }) @IsEnum(AttributeType) type: AttributeType;
  @ApiPropertyOptional({ type: [AttributeOptionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttributeOptionDto)
  options?: AttributeOptionDto[];
  @ApiPropertyOptional() @IsOptional() @IsString() unit?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() min?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() max?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isRequired?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isFilterable?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() showOnCard?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() sortOrder?: number;
}
