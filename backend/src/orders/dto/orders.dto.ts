import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DeliveryMode, OrderStatus, PaymentMethod, PaymentStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class CreateOrderDto {
  @ApiProperty() @IsString() listingId: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @IsInt() @Min(1) quantity?: number;
  @ApiProperty({ enum: PaymentMethod }) @IsEnum(PaymentMethod) paymentMethod: PaymentMethod;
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
  @ApiPropertyOptional({ description: 'Achat protégé : Ardoland garde le paiement jusqu\'à la réception' }) @IsOptional() @IsBoolean() protected?: boolean;
}

export class AcceptOrderDto {
  @ApiPropertyOptional({ description: 'Frais de livraison facturés par le vendeur' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  deliveryFee?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) sellerNote?: string;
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
  @ApiPropertyOptional({ enum: ['held', 'payout', 'refund', 'dispute', 'done'] }) @IsOptional() @IsIn(['held', 'payout', 'refund', 'dispute', 'done']) view?: 'held' | 'payout' | 'refund' | 'dispute' | 'done';
}

export class EscrowReferenceDto {
  @ApiPropertyOptional({ description: 'Référence du transfert Mobile Money effectué' }) @IsOptional() @IsString() @MaxLength(120) reference?: string;
}
