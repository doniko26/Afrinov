import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export class StartPhoneVerificationDto {
  @ApiProperty({ example: '+224620000000' }) @IsString() @MaxLength(20) phone: string;
  /** déménagement : pays à appliquer une fois le numéro prouvé */
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
}

export class ConfirmPhoneCodeDto {
  @ApiProperty() @IsString() @Matches(/^\d{6}$/) code: string;
}
