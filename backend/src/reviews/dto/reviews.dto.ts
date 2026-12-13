import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReviewContext } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class CreateReviewDto {
  @ApiProperty() @IsString() targetUserId: string;
  @ApiProperty({ enum: ReviewContext }) @IsEnum(ReviewContext) context: ReviewContext;
  @ApiProperty({ minimum: 1, maximum: 5 }) @IsInt() @Min(1) @Max(5) rating: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1500) comment?: string;
  @ApiPropertyOptional({ description: 'Commande terminée' }) @IsOptional() @IsString() orderId?: string;
  @ApiPropertyOptional({ description: 'Livraison effectuée (avis livreur)' }) @IsOptional() @IsString() deliveryId?: string;
  @ApiPropertyOptional({ description: 'Annonce discutée (transaction conclue hors application)' }) @IsOptional() @IsString() listingId?: string;
  @ApiPropertyOptional({ description: 'Artisan retenu (ProRequestTarget) — avis de contexte PRO' }) @IsOptional() @IsString() proTargetId?: string;
}

export class ReplyReviewDto {
  @ApiProperty() @IsString() @Length(1, 1500) reply: string;
}

export class ListReviewsDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ReviewContext }) @IsOptional() @IsEnum(ReviewContext) context?: ReviewContext;
}

export class AdminReviewsDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() hidden?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() targetId?: string;
}

export class HideReviewDto {
  @ApiProperty() @IsBoolean() hidden: boolean;
}
