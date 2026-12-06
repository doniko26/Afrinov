import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../common/dto/pagination.dto';

export const BUSINESS_DOC_TYPES = ['RCCM', 'TAX_ID', 'TRADE_LICENSE', 'ADDRESS_PROOF', 'OTHER'] as const;

export class BusinessDocumentDto {
  @ApiProperty({ enum: BUSINESS_DOC_TYPES }) @IsIn(BUSINESS_DOC_TYPES as unknown as string[]) docType: string;
  @ApiPropertyOptional({ description: 'Numéro du document (RCCM, NIF, NINEA, IFU…)' }) @IsOptional() @IsString() @MaxLength(60) number?: string;
}

export class BusinessDecisionDto {
  @ApiProperty({ enum: ['VERIFIED', 'REJECTED'] }) @IsIn(['VERIFIED', 'REJECTED']) status: 'VERIFIED' | 'REJECTED';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export const REVIEW_STATUSES = ['PENDING', 'VERIFIED', 'REJECTED'] as const;

/** File de vérification : en attente (par défaut) ou historique des pièces déjà traitées. */
export class VerificationQueueDto extends PaginationDto {
  @ApiPropertyOptional({ enum: REVIEW_STATUSES, default: 'PENDING' }) @IsOptional() @IsIn(REVIEW_STATUSES as unknown as string[]) status: (typeof REVIEW_STATUSES)[number] = 'PENDING';
}
