import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AccountType, Locale } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trimLower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toLowerCase() : value);
export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

export class CheckEmailDto {
  @ApiProperty({ example: 'awa@example.com' })
  @Transform(trimLower)
  @IsEmail()
  email: string;
}

export class RegisterDto {
  @ApiProperty() @Transform(trimLower) @IsEmail() email: string;

  @ApiProperty({ description: '8 caractères min., au moins une lettre et un chiffre' })
  @Matches(PASSWORD_REGEX, { message: 'password: 8 caractères minimum avec au moins une lettre et un chiffre' })
  password: string;

  @ApiProperty({ example: 'Awa Boutique' })
  @IsString()
  @Length(2, 40)
  displayName: string;

  @ApiPropertyOptional({ enum: AccountType })
  @IsOptional()
  @IsEnum(AccountType)
  accountType?: AccountType;

  @ApiPropertyOptional({ example: 'GN' })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  countryCode?: string;

  @ApiPropertyOptional({ example: '+224620000000' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @ApiPropertyOptional({ enum: Locale })
  @IsOptional()
  @IsEnum(Locale)
  locale?: Locale;

  @ApiProperty({ description: 'Acceptation des CGU (obligatoire)' })
  @IsBoolean()
  @Equals(true)
  acceptTerms: boolean;
}

export class LoginDto {
  @ApiProperty() @Transform(trimLower) @IsEmail() email: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) password: string;
}

export class AdminLoginDto extends LoginDto {
  @ApiPropertyOptional({ description: 'Code reçu par e-mail (2e étape)' })
  @IsOptional()
  @Matches(/^\d{6}$/)
  code?: string;
}

export class GoogleLoginDto {
  @ApiProperty({ description: 'ID token renvoyé par Google Sign-In' })
  @IsString()
  idToken: string;

  @ApiPropertyOptional({ enum: Locale }) @IsOptional() @IsEnum(Locale) locale?: Locale;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
}

/** Connexion par code e-mail, étape 1 : demander l'envoi du code. */
export class LoginCodeRequestDto {
  @ApiProperty({ example: 'awa@example.com' }) @Transform(trimLower) @IsEmail() email: string;
  @ApiPropertyOptional({ enum: Locale }) @IsOptional() @IsEnum(Locale) locale?: Locale;
}

/** Connexion par code e-mail, étape 2 : le code reçu (ouvre la session, ou crée le compte s'il n'existe pas encore). */
export class LoginCodeVerifyDto {
  @ApiProperty() @Transform(trimLower) @IsEmail() email: string;
  @ApiProperty({ example: '123456' }) @Matches(/^\d{6}$/) code: string;
  @ApiPropertyOptional({ enum: Locale }) @IsOptional() @IsEnum(Locale) locale?: Locale;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
}

export class RefreshDto {
  @ApiProperty() @IsString() @MinLength(20) refreshToken: string;
}

export class VerifyCodeDto {
  @ApiProperty({ example: '123456' }) @Matches(/^\d{6}$/) code: string;
}

export class ForgotPasswordDto {
  @ApiProperty() @Transform(trimLower) @IsEmail() email: string;
}

export class ResetPasswordDto {
  @ApiProperty() @Transform(trimLower) @IsEmail() email: string;
  @ApiProperty() @Matches(/^\d{6}$/) code: string;
  @ApiProperty() @Matches(PASSWORD_REGEX, { message: 'password: 8 caractères minimum avec au moins une lettre et un chiffre' })
  password: string;
}

export class ChangePasswordDto {
  @ApiPropertyOptional({ description: 'Obligatoire si le compte a déjà un mot de passe' })
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @ApiProperty() @Matches(PASSWORD_REGEX, { message: 'password: 8 caractères minimum avec au moins une lettre et un chiffre' })
  newPassword: string;
}
