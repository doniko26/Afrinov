import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReportReason, ReportStatus, ReportTarget } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class CreateReportDto {
  @ApiProperty({ enum: ReportTarget }) @IsEnum(ReportTarget) targetType: ReportTarget;
  @ApiProperty({ description: "Id de l'annonce, de l'utilisateur, du message ou de l'avis" }) @IsString() targetId: string;
  @ApiProperty({ enum: ReportReason }) @IsEnum(ReportReason) reason: ReportReason;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) details?: string;
}

export class AdminReportsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ReportStatus }) @IsOptional() @IsEnum(ReportStatus) status?: ReportStatus;
  @ApiPropertyOptional({ enum: ReportTarget }) @IsOptional() @IsEnum(ReportTarget) targetType?: ReportTarget;
}

export class HandleReportDto {
  @ApiProperty({ enum: ['IN_REVIEW', 'RESOLVED', 'DISMISSED'] }) @IsIn(['IN_REVIEW', 'RESOLVED', 'DISMISSED']) status: 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) resolution?: string;
}
