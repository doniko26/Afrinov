import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EscrowMode, PackStatus, PayoutMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsIn, IsNumber, IsObject, IsOptional, IsString, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PAY_CHANNELS } from './pack.logic';

export class ComplianceItemDto {
  @ApiProperty() @IsString() @MaxLength(40) key: string;
  @ApiProperty() @IsBoolean() done: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class UpdatePackDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() listingEnabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() residenceEnabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() payFromEnabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() payToEnabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) chargeCurrency?: string;
  @ApiPropertyOptional({ isArray: true, enum: PAY_CHANNELS }) @IsOptional() @IsArray() @ArrayMaxSize(5) @IsIn(PAY_CHANNELS, { each: true }) payChannels?: string[];
  @ApiPropertyOptional({ enum: ['stripe', 'cinetpay'] }) @IsOptional() @IsIn(['stripe', 'cinetpay']) provider?: string;
  @ApiPropertyOptional({ isArray: true, enum: PayoutMethod }) @IsOptional() @IsArray() @ArrayMaxSize(10) @IsEnum(PayoutMethod, { each: true }) payoutMethods?: PayoutMethod[];
  @ApiPropertyOptional({ enum: EscrowMode }) @IsOptional() @IsEnum(EscrowMode) escrowMode?: EscrowMode;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(1_000_000) minPaymentPivot?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(10_000_000) maxPaymentPivot?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(10_000_000) kycThresholdPivot?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(30) diasporaFeePct?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(15) fxMarkupPct?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(100) reservationPct?: number;
  @ApiPropertyOptional({ nullable: true, description: 'null = hérite du réglage global' }) @IsOptional() @IsBoolean() identityToPublish?: boolean | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsBoolean() selfieRequired?: boolean | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsBoolean() businessDocsRequired?: boolean | null;
  @ApiPropertyOptional() @IsOptional() @IsObject() legal?: Record<string, unknown>;
  @ApiPropertyOptional({ type: [ComplianceItemDto] }) @IsOptional() @IsArray() @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => ComplianceItemDto) compliance?: ComplianceItemDto[];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

export class PackStatusDto {
  @ApiProperty({ enum: PackStatus }) @IsEnum(PackStatus) status: PackStatus;
  @ApiPropertyOptional({ description: "L'admin assume les points de conformité non validés" }) @IsOptional() @IsBoolean() acknowledge?: boolean;
}

export class PayoutAccountDto {
  @ApiProperty({ enum: PayoutMethod }) @IsEnum(PayoutMethod) method: PayoutMethod;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
  @ApiProperty() @IsString() @Length(2, 120) holderName: string;
  @ApiPropertyOptional({ description: 'Numéro mobile money (avec indicatif)' }) @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) bankName?: string;
  @ApiPropertyOptional({ description: 'IBAN ou numéro de compte' }) @IsOptional() @IsString() @MaxLength(40) iban?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isDefault?: boolean;
}
