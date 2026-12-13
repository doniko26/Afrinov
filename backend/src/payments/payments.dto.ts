import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentPurpose, PayinStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../common/dto/pagination.dto';

export class AdminPayinsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: PayinStatus }) @IsOptional() @IsEnum(PayinStatus) status?: PayinStatus;
  @ApiPropertyOptional({ enum: PaymentPurpose }) @IsOptional() @IsEnum(PaymentPurpose) purpose?: PaymentPurpose;
  @ApiPropertyOptional({ enum: ['cinetpay', 'stripe', 'manual'] }) @IsOptional() @IsIn(['cinetpay', 'stripe', 'manual']) provider?: string;
  @ApiPropertyOptional({ description: 'Virements déclarés par le payeur' }) @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() declared?: boolean;
}

export class DeclareTransferDto {
  @ApiPropertyOptional({ description: "Référence de l'opération bancaire" }) @IsOptional() @IsString() @MaxLength(120) proofRef?: string;
}

export class ConfirmTransferDto {
  @ApiPropertyOptional({ description: 'Montant réellement reçu (contrôle)' }) @IsOptional() @IsNumber() @Min(0) receivedAmount?: number;
}

export class RejectTransferDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) reason?: string;
}
