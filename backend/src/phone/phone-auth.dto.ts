import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AccountType, Locale } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);

class PhoneBase {
  @ApiProperty({ example: 'GN' }) @IsString() @Length(2, 2) countryCode: string;
  @ApiProperty({ example: '620 00 00 00' }) @IsString() @MaxLength(20) phone: string;
}

export class PhoneCheckDto extends PhoneBase {}

export class PhoneChallengeDto extends PhoneBase {
  @ApiProperty({ enum: ['SIGNUP', 'RESET'] }) @IsIn(['SIGNUP', 'RESET']) purpose: 'SIGNUP' | 'RESET';
  @ApiPropertyOptional({ enum: Locale }) @IsOptional() @IsEnum(Locale) locale?: Locale;
}

export class PhoneConfirmDto {
  @ApiProperty() @IsString() @Matches(/^\d{6}$/) code: string;
}

export class PhoneRegisterDto {
  @ApiProperty() @IsString() @MaxLength(40) challengeId: string;
  @ApiProperty({ description: '6 chiffres' }) @IsString() @MaxLength(12) pin: string;
  @ApiProperty({ example: 'Awa Boutique' }) @IsString() @Length(2, 40) displayName: string;
  @ApiPropertyOptional({ enum: AccountType }) @IsOptional() @IsEnum(AccountType) accountType?: AccountType;
  @ApiPropertyOptional({ enum: Locale }) @IsOptional() @IsEnum(Locale) locale?: Locale;
}

export class PhonePinLoginDto extends PhoneBase {
  @ApiProperty() @IsString() @MaxLength(12) pin: string;
}

export class PhoneResetDto {
  @ApiProperty() @IsString() @MaxLength(40) challengeId: string;
  @ApiProperty() @IsString() @MaxLength(12) pin: string;
}

export class SetPinDto {
  @ApiProperty() @IsString() @MaxLength(12) pin: string;
  @ApiPropertyOptional({ description: "obligatoire si le compte a déjà un code secret" }) @IsOptional() @IsString() @MaxLength(12) currentPin?: string;
}

export class AddEmailDto {
  @ApiProperty() @Transform(trimLower) @IsEmail() email: string;
}

export class ConfirmEmailDto {
  @ApiProperty() @Transform(trimLower) @IsEmail() email: string;
  @ApiProperty() @IsString() @Matches(/^\d{6}$/) code: string;
}
