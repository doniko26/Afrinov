import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DeliveryMode, InspectionPhase, OrderKind, OrderStatus, PaymentMethod, PaymentStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ALL_ZONES } from '../inspection.logic';

export class CreateOrderDto {
  @ApiProperty() @IsString() listingId: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @IsInt() @Min(1) quantity?: number;
  @ApiPropertyOptional({ enum: PaymentMethod, description: 'Ignoré pour un achat protégé / paiement depuis l\'étranger' }) @IsOptional() @IsEnum(PaymentMethod) paymentMethod?: PaymentMethod;
  @ApiProperty({ enum: DeliveryMode }) @IsEnum(DeliveryMode) deliveryMode: DeliveryMode;
  @ApiPropertyOptional() @IsOptional() @IsString() deliveryCityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) deliveryNeighborhood?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) deliveryLandmark?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) deliveryPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) buyerNote?: string;
  @ApiPropertyOptional({ description: "Achat au prix d'une offre acceptée dans la messagerie" })
  @IsOptional()
  @IsString()
  offerMessageId?: string;
  @ApiPropertyOptional({ description: 'Achat protégé : Occa’Z Market garde le paiement jusqu\'à la réception' }) @IsOptional() @IsBoolean() protected?: boolean;
  @ApiPropertyOptional({ enum: OrderKind, default: 'PURCHASE', description: 'Achat, location ou acompte de réservation' }) @IsOptional() @IsEnum(OrderKind) kind?: OrderKind;
  @ApiPropertyOptional({ description: 'Location : nombre de périodes (mois, jours…)' }) @IsOptional() @IsInt() @Min(1) @Max(120) periods?: number;
  @ApiPropertyOptional({ description: "Pays depuis lequel on paie (diaspora), ex. FR, US" }) @IsOptional() @IsString() @Length(2, 2) payerCountryCode?: string;
  @ApiPropertyOptional({ description: 'Personne de confiance sur place (visite, remise des clés)' }) @IsOptional() @IsString() @MaxLength(120) onSiteName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) onSitePhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) onSiteRelation?: string;
}

export class AcceptOrderDto {
  @ApiPropertyOptional({ description: 'Frais de livraison facturés par le vendeur' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  deliveryFee?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) sellerNote?: string;
  @ApiPropertyOptional({ description: 'Location : caution demandée (incluse dans le total payé)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  securityDeposit?: number;
  @ApiPropertyOptional({ description: 'Compte de versement du vendeur (obligatoire pour un paiement depuis l\'étranger ; défaut : compte par défaut)' }) @IsOptional() @IsString() payoutAccountId?: string;
}

export class PayOrderDto {
  @ApiPropertyOptional({ enum: ['CARD', 'MOBILE_MONEY', 'BANK_TRANSFER'], description: 'Moyen de paiement (paiement depuis l\'étranger)' }) @IsOptional() @IsIn(['CARD', 'MOBILE_MONEY', 'BANK_TRANSFER']) channel?: 'CARD' | 'MOBILE_MONEY' | 'BANK_TRANSFER';
}

export class HandoverDto {
  @ApiProperty({ description: 'Code à 6 chiffres donné par l\'acheteur' }) @IsString() @Matches(/^\d{6}$/) code: string;
}

export class ReasonDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class PaymentUpdateDto {
  @ApiProperty({ enum: PaymentStatus }) @IsEnum(PaymentStatus) paymentStatus: PaymentStatus;
  @ApiPropertyOptional({ description: 'Référence de transaction mobile money / virement' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentReference?: string;
}

export class ListOrdersDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['buyer', 'seller'] }) @IsOptional() @IsIn(['buyer', 'seller']) role?: 'buyer' | 'seller';
  @ApiPropertyOptional({ enum: OrderStatus }) @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
}

export class AdminOrdersDto extends PaginationDto {
  @ApiPropertyOptional({ enum: OrderStatus }) @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() q?: string;
}

export class AdminOrderStatusDto {
  @ApiProperty({ enum: OrderStatus }) @IsEnum(OrderStatus) status: OrderStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class AdminEscrowDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['held', 'payout', 'refund', 'dispute', 'deposit', 'done'] }) @IsOptional() @IsIn(['held', 'payout', 'refund', 'dispute', 'deposit', 'done']) view?: 'held' | 'payout' | 'refund' | 'dispute' | 'deposit' | 'done';
}

export class EscrowReferenceDto {
  @ApiPropertyOptional({ description: 'Référence du transfert Mobile Money effectué' }) @IsOptional() @IsString() @MaxLength(120) reference?: string;
}

export class DepositClaimDto {
  @ApiProperty({ description: 'Montant à retenir sur la caution' }) @IsNumber() @Min(0) amount: number;
  @ApiProperty() @IsString() @Length(3, 1000) reason: string;
}

export class DepositContestDto {
  @ApiProperty() @IsString() @Length(3, 1000) note: string;
}

export class DepositDecisionDto {
  @ApiProperty({ description: 'Part de la caution due au propriétaire (0 = tout au locataire)' }) @IsNumber() @Min(0) retained: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class InspectionPhotoDto {
  @ApiProperty({ enum: InspectionPhase }) @IsEnum(InspectionPhase) phase: InspectionPhase;
  @ApiPropertyOptional({ enum: ALL_ZONES }) @IsOptional() @IsIn(ALL_ZONES) zone?: string;
}
