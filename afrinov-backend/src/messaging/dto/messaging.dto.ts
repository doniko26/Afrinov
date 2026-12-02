import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNumber, IsOptional, IsPositive, IsString, Length, Max, Min } from 'class-validator';

export class StartConversationDto {
  @ApiPropertyOptional({ description: "Annonce concernée (cas standard)" }) @IsOptional() @IsString() listingId?: string;
  @ApiPropertyOptional({ description: 'Contact direct (ex : un livreur) sans annonce' }) @IsOptional() @IsString() recipientId?: string;
  @ApiProperty() @IsString() @Length(1, 4000) body: string;
}

export class SendMessageDto {
  @ApiProperty() @IsString() @Length(1, 4000) body: string;
}

export class OfferDto {
  @ApiProperty() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @IsPositive() amount: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(0, 500) note?: string;
}

export class RespondOfferDto {
  @ApiProperty() @IsBoolean() accept: boolean;
}

export class ListMessagesDto {
  @ApiPropertyOptional({ description: 'Pagination par curseur : id du plus ancien message déjà chargé' })
  @IsOptional()
  @IsString()
  before?: string;

  @ApiPropertyOptional({ default: 30 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 30;
}

export class ListConversationsDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit = 20;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() archived?: boolean;
}

export class ArchiveDto {
  @ApiProperty() @IsBoolean() archived: boolean;
}
