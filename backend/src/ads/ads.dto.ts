import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AdPlacement } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, IsUrl, Length, Max, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../common/dto/pagination.dto';

const bool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

/** Corps multipart : l'image arrive dans le champ « image ». */
export class UpsertAdDto {
  @ApiProperty() @IsString() @MaxLength(120) title: string;
  @ApiProperty() @IsString() @MaxLength(120) advertiser: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) contact?: string;
  @ApiPropertyOptional() @IsOptional() @IsUrl({ require_protocol: true }) targetUrl?: string;
  @ApiProperty({ enum: AdPlacement }) @IsEnum(AdPlacement) placement: AdPlacement;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
  @ApiProperty() @IsDateString() startsAt: string;
  @ApiProperty() @IsDateString() endsAt: string;
  @ApiPropertyOptional() @IsOptional() @Transform(bool) @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) priceAmount?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) currencyCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class AdsQueryDto {
  @ApiProperty({ enum: AdPlacement }) @IsEnum(AdPlacement) placement: AdPlacement;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) country?: string;
}

export class AdminAdsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['live', 'scheduled', 'ended', 'inactive'] }) @IsOptional() @IsString() state?: string;
}

/** Campagne achetée par un annonceur (multipart : image dans le champ « image »). */
export class CreateMyAdDto {
  @ApiProperty() @IsString() @MaxLength(120) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) advertiser?: string;
  @ApiPropertyOptional() @IsOptional() @IsUrl({ require_protocol: true }) targetUrl?: string;
  @ApiProperty({ enum: AdPlacement }) @IsEnum(AdPlacement) placement: AdPlacement;
  @ApiProperty({ description: 'Nombre de jours de diffusion' }) @Type(() => Number) @IsInt() @Min(1) @Max(90) days: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() startsAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) promoCode?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(bool) @IsBoolean() online?: boolean;
}

export class RejectAdDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
