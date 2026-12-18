import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class UpsertRentalOfferDto {
  @ApiProperty({ description: 'Prix par jour (devise de l\'annonce)' }) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) pricePerDay: number;
  @ApiPropertyOptional({ nullable: true, description: 'Prix de 7 jours' }) @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) pricePerWeek?: number | null;
  @ApiPropertyOptional({ nullable: true, description: 'Prix de 30 jours' }) @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) pricePerMonth?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) securityDeposit?: number | null;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) minDays?: number;
  @ApiPropertyOptional({ default: 90 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(365) maxDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() withDriver?: boolean;
  @ApiPropertyOptional({ nullable: true, description: 'Km inclus par jour ; vide = illimité' }) @IsOptional() @Type(() => Number) @IsInt() @Min(10) @Max(5000) mileageLimitKm?: number | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(300) pickupNote?: string | null;
  @ApiPropertyOptional({ description: 'Réservation immédiate, sans validation du propriétaire' }) @IsOptional() @IsBoolean() instantBooking?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class QuoteQueryDto {
  @ApiProperty({ example: '2026-12-24' }) @IsString() @Matches(DAY) start: string;
  @ApiProperty({ example: '2026-12-31', description: 'Jour de restitution (non facturé)' }) @IsString() @Matches(DAY) end: string;
}

export class CreateRentalBookingDto extends QuoteQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) message?: string;
}

export class RentalReasonDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class CreateRentalBlockDto extends QuoteQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class MyRentalsDto {
  @ApiPropertyOptional({ enum: ['renter', 'owner'], default: 'renter' }) @IsOptional() @IsIn(['renter', 'owner']) role?: 'renter' | 'owner';
}
