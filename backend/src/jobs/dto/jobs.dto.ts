import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ApplicationStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export const EDUCATION_LEVELS = ['NONE', 'PRIMARY', 'SECONDARY', 'BAC', 'BAC_2', 'BAC_3', 'BAC_5', 'DOCTORATE', 'VOCATIONAL'] as const;
export const AVAILABILITIES = ['IMMEDIATE', 'ONE_WEEK', 'ONE_MONTH', 'NEGOTIABLE'] as const;

export class ExperienceDto {
  @ApiProperty() @IsString() @Length(2, 120) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) company?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) location?: string;
  @ApiProperty() @IsDateString() startDate: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() endDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string;
}

export class EducationDto {
  @ApiProperty() @IsString() @Length(2, 120) degree: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) school?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) field?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1950) @Max(2100) year?: number;
}

export class UpsertProfessionalProfileDto {
  @ApiProperty({ example: 'Électricien bâtiment — 8 ans d\'expérience' }) @IsString() @Length(3, 120) headline: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(3000) summary?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) trades?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) skills?: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) languages?: string[];
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(60) experienceYears?: number;
  @ApiPropertyOptional({ enum: EDUCATION_LEVELS }) @IsOptional() @IsIn(EDUCATION_LEVELS as unknown as string[]) educationLevel?: string;
  @ApiPropertyOptional({ enum: AVAILABILITIES }) @IsOptional() @IsIn(AVAILABILITIES as unknown as string[]) availability?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) expectedSalary?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) currencyCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isOpenToWork?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPublic?: boolean;
  @ApiPropertyOptional({ type: [ExperienceDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ExperienceDto)
  experiences?: ExperienceDto[];
  @ApiPropertyOptional({ type: [EducationDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EducationDto)
  educations?: EducationDto[];
}

export class TalentSearchDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Métier, compétence, titre…' }) @IsOptional() @IsString() @MaxLength(80) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() trade?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) minExperience?: number;
  @ApiPropertyOptional({ enum: EDUCATION_LEVELS }) @IsOptional() @IsIn(EDUCATION_LEVELS as unknown as string[]) educationLevel?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() openToWork?: boolean;
}

export class ApplyDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(3000) coverLetter?: string;
}

export class ApplicationStatusDto {
  @ApiProperty({ enum: ['VIEWED', 'SHORTLISTED', 'REJECTED', 'HIRED'] })
  @IsIn(['VIEWED', 'SHORTLISTED', 'REJECTED', 'HIRED'])
  status: ApplicationStatus;
}

export class ListApplicationsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ApplicationStatus }) @IsOptional() @IsEnum(ApplicationStatus) status?: ApplicationStatus;
}
