import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PromoKind } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsString, Length, Matches, MaxLength, Min } from 'class-validator';

export class UpsertPromoCodeDto {
  @ApiProperty() @Matches(/^[A-Za-z0-9_-]{3,30}$/) code: string;
  @ApiProperty({ enum: PromoKind }) @IsEnum(PromoKind) kind: PromoKind;
  @ApiProperty() @Type(() => Number) @IsNumber() @Min(0) value: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) currencyCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) maxUses?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) perUserLimit?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() startsAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() endsAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) note?: string;
}

export class CodeDto {
  @ApiProperty() @IsString() @Length(3, 30) code: string;
}

export class QuoteDto extends CodeDto {
  @ApiProperty({ description: 'Montant avant réduction' }) @Type(() => Number) @IsNumber() @Min(0) amount: number;
  @ApiProperty() @IsString() @Length(3, 3) currencyCode: string;
}
