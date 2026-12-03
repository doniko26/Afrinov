import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentPurpose, PayinStatus } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../common/dto/pagination.dto';

export class AdminPayinsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: PayinStatus }) @IsOptional() @IsEnum(PayinStatus) status?: PayinStatus;
  @ApiPropertyOptional({ enum: PaymentPurpose }) @IsOptional() @IsEnum(PaymentPurpose) purpose?: PaymentPurpose;
}
