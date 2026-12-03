import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod, PlanKind, SubscriptionStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsObject, IsOptional, IsString, Length, Matches, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../common/dto/pagination.dto';

export class SubscribeDto {
  @ApiProperty() @IsString() planId: string;
  @ApiPropertyOptional({ enum: PaymentMethod }) @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @ApiPropertyOptional({ description: 'Référence de la transaction Mobile Money' }) @IsOptional() @IsString() @MaxLength(120) paymentReference?: string;
  @ApiPropertyOptional({ description: 'Payer en ligne (Mobile Money / carte)' }) @IsOptional() @IsBoolean() online?: boolean;
  @ApiPropertyOptional({ description: 'Code promo' }) @IsOptional() @IsString() @MaxLength(30) promoCode?: string;
}

export class UpsertSubscriptionPlanDto {
  @ApiProperty() @Matches(/^[a-z0-9_-]{2,40}$/) key: string;
  @ApiProperty({ enum: PlanKind }) @IsEnum(PlanKind) kind: PlanKind;
  @ApiProperty() @IsObject() name: Record<string, string>;
  @ApiPropertyOptional() @IsOptional() @IsObject() description?: Record<string, string>;
  @ApiProperty() @IsInt() @Min(1) durationDays: number;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(0) price: number;
  @ApiProperty() @IsString() @Length(3, 3) currencyCode: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) maxActiveListings?: number;
  @ApiPropertyOptional({ description: 'Crédits de mise en avant offerts à l\'activation' }) @IsOptional() @IsInt() @Min(0) includedBoosts?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() sortOrder?: number;
}

export class AdminPaymentsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['PENDING_PAYMENT', 'ACTIVE', 'EXPIRED', 'CANCELLED'] })
  @IsOptional()
  @IsEnum(SubscriptionStatus)
  status?: SubscriptionStatus;
}
