import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class LinkGoParcelDto {
  @ApiProperty({ description: "Numéro de suivi Occa'Z GO (OCZ + 10 caractères)", example: 'OCZ7F3A91C2B0' })
  @IsString()
  @MinLength(8)
  @MaxLength(30)
  trackingNumber: string;
}
