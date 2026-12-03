import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod, PromotionStatus, PromotionType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsObject, IsOptional, IsString, Length, Matches, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class UpsertPlanDto {
  @ApiProperty() @Matches(/^[a-z0-9_-]{2,40}$/) key: string;
  @ApiProperty({ enum: PromotionType }) @IsEnum(PromotionType) type: PromotionType;
  @ApiProperty() @IsObject() name: Record<string, string>;
  @ApiPropertyOptional() @IsOptional() @IsObject() description?: Record<string, string>;
  @ApiProperty() @IsInt() @Min(1) durationDays: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(0) price: number;
  @ApiProperty() @IsString() @Length(3, 3) currencyCode: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() sortOrder?: number;
}

export class RequestPromotionDto {
  @ApiProperty() @IsString() planId: string;
  @ApiPropertyOptional({ enum: PaymentMethod }) @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @ApiPropertyOptional({ description: 'Référence de la transaction mobile money' }) @IsOptional() @IsString() @MaxLength(120) paymentReference?: string;
  @ApiPropertyOptional({ description: 'Payer en ligne (Mobile Money / carte) via CinetPay' }) @IsOptional() @IsBoolean() online?: boolean;
  @ApiPropertyOptional({ description: 'Code promo' }) @IsOptional() @IsString() @MaxLength(30) promoCode?: string;
  @ApiPropertyOptional({ description: 'Utiliser 1 crédit de mise en avant' }) @IsOptional() @IsBoolean() useCredit?: boolean;
}

export class AdminPromotionsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: PromotionStatus }) @IsOptional() @IsEnum(PromotionStatus) status?: PromotionStatus;
}
