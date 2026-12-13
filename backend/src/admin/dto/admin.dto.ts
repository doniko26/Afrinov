import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AccountType, UserStatus, VerificationStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { Allow, ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsOptional, IsString, Length, Matches, MaxLength, IsObject, IsEmail } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class AdminUsersDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'E-mail, pseudo, téléphone ou id' }) @IsOptional() @IsString() @MaxLength(120) q?: string;
  @ApiPropertyOptional({ enum: UserStatus }) @IsOptional() @IsEnum(UserStatus) status?: UserStatus;
  @ApiPropertyOptional({ enum: AccountType }) @IsOptional() @IsEnum(AccountType) accountType?: AccountType;
  @ApiPropertyOptional() @IsOptional() @IsString() role?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
  @ApiPropertyOptional({ enum: VerificationStatus }) @IsOptional() @IsEnum(VerificationStatus) identityStatus?: VerificationStatus;
}

export class SuspendUserDto {
  @ApiProperty() @IsString() @Length(3, 500) reason: string;
  @ApiPropertyOptional({ description: 'Fin de suspension (vide = durée indéterminée)' }) @IsOptional() @IsDateString() until?: string;
}

export class BanUserDto {
  @ApiProperty() @IsString() @Length(3, 500) reason: string;
}

export class AdminUpdateUserDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 40) displayName?: string;
  @ApiPropertyOptional({ enum: AccountType }) @IsOptional() @IsEnum(AccountType) accountType?: AccountType;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() emailVerified?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() phoneVerified?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() shopVerified?: boolean;
}

export class SetRolesDto {
  @ApiProperty({ type: [String], example: ['MODERATOR'] }) @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) roles: string[];
}

export class UpsertRoleDto {
  @ApiProperty() @Matches(/^[A-Z][A-Z0-9_]{2,40}$/) key: string;
  @ApiProperty() @IsString() @Length(2, 60) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) description?: string;
  @ApiProperty({ type: [String] }) @IsArray() @IsString({ each: true }) permissions: string[];
}

export class IdentityDecisionDto {
  @ApiProperty({ enum: ['VERIFIED', 'REJECTED'] }) @IsIn(['VERIFIED', 'REJECTED']) status: 'VERIFIED' | 'REJECTED';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
  @ApiPropertyOptional({ description: 'Contrôles cochés par le staff : faceMatch, nameMatch, documentValid, codeVisible' }) @IsOptional() @IsObject() checklist?: Record<string, boolean>;
}

export class AuditQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() actorId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() entityType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() entityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() action?: string;
}

export class UpdateSettingDto {
  @ApiProperty({ description: 'Nouvelle valeur (nombre, booléen, texte, liste, objet…)' })
  @Allow()
  value: unknown;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() isPublic?: boolean;
}

export class MailTestDto {
  /** par défaut : l'adresse de l'administrateur connecté */
  @IsOptional()
  @IsEmail()
  to?: string;
}
