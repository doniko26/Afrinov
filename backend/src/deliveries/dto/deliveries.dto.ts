import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CourierStatus, DeliveryStatus, VehicleType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class CourierApplyDto {
  @ApiProperty({ enum: VehicleType }) @IsEnum(VehicleType) vehicleType: VehicleType;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) vehiclePlate?: string;
  @ApiProperty() @IsString() baseCityId: string;
  @ApiPropertyOptional({ type: [String], description: 'Villes desservies' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  zoneCityIds?: string[];
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) basePrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) pricePerKm?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) currencyCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) bio?: string;
}

export class CourierUpdateDto {
  @ApiPropertyOptional({ enum: VehicleType }) @IsOptional() @IsEnum(VehicleType) vehicleType?: VehicleType;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) vehiclePlate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() baseCityId?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) zoneCityIds?: string[];
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) basePrice?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) pricePerKm?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) bio?: string;
}

export class AvailabilityDto {
  @ApiProperty() @IsBoolean() isAvailable: boolean;
}

export class ListCouriersDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() cityId?: string;
  @ApiPropertyOptional({ enum: VehicleType }) @IsOptional() @IsEnum(VehicleType) vehicleType?: VehicleType;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() available?: boolean;
}

export class AdminCouriersDto extends PaginationDto {
  @ApiPropertyOptional({ enum: CourierStatus }) @IsOptional() @IsEnum(CourierStatus) status?: CourierStatus;
}

export class CourierDecisionDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED', 'SUSPENDED'] }) @IsIn(['APPROVED', 'REJECTED', 'SUSPENDED']) status: 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class CreateDeliveryDto {
  @ApiPropertyOptional({ description: 'Commande Occa’Z Market à livrer (pré-remplit les adresses)' }) @IsOptional() @IsString() orderId?: string;
  @ApiPropertyOptional({ description: 'Livreur choisi directement (sinon la course est proposée à tous les livreurs de la zone)' })
  @IsOptional()
  @IsString()
  courierId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() pickupCityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) pickupAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsLatitude() pickupLatitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsLongitude() pickupLongitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) pickupContactPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() dropoffCityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) dropoffAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsLatitude() dropoffLatitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsLongitude() dropoffLongitude?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) dropoffContactName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) dropoffContactPhone?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) packageDescription?: string;
  @ApiPropertyOptional({ enum: ['SMALL', 'MEDIUM', 'LARGE', 'XL'] }) @IsOptional() @IsIn(['SMALL', 'MEDIUM', 'LARGE', 'XL']) packageSize?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber() @Min(0) proposedFee?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(3, 3) currencyCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() scheduledAt?: string;
}

export class AcceptDeliveryDto {
  @ApiPropertyOptional({ description: 'Tarif proposé par le livreur (sinon le tarif proposé par le marchand)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fee?: number;
}

export class DeliverDto {
  @ApiProperty({ description: 'Code à 6 chiffres remis par le destinataire' }) @Matches(/^\d{6}$/) code: string;
}

export class LocationDto {
  @ApiProperty() @IsLatitude() latitude: number;
  @ApiProperty() @IsLongitude() longitude: number;
}

export class NoteDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class ListDeliveriesDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['requester', 'courier'] }) @IsOptional() @IsIn(['requester', 'courier']) role?: 'requester' | 'courier';
  @ApiPropertyOptional({ enum: DeliveryStatus }) @IsOptional() @IsEnum(DeliveryStatus) status?: DeliveryStatus;
}
