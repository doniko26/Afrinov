import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const BUSINESS_DOC_TYPES = ['RCCM', 'TAX_ID', 'TRADE_LICENSE', 'ADDRESS_PROOF', 'OTHER'] as const;

export class BusinessDocumentDto {
  @ApiProperty({ enum: BUSINESS_DOC_TYPES }) @IsIn(BUSINESS_DOC_TYPES as unknown as string[]) docType: string;
  @ApiPropertyOptional({ description: 'Numéro du document (RCCM, NIF, NINEA, IFU…)' }) @IsOptional() @IsString() @MaxLength(60) number?: string;
}

export class BusinessDecisionDto {
  @ApiProperty({ enum: ['VERIFIED', 'REJECTED'] }) @IsIn(['VERIFIED', 'REJECTED']) status: 'VERIFIED' | 'REJECTED';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
