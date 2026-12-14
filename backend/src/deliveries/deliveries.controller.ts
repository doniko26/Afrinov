import { Throttle } from '@nestjs/throttler';
import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, RequirePermissions, SkipPhoneCheck } from '../common/decorators';
import { PaginationDto } from '../common/dto/pagination.dto';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { CouriersService } from './couriers.service';
import { DeliveriesService } from './deliveries.service';
import {
  AcceptDeliveryDto,
  AdminCouriersDto,
  AvailabilityDto,
  CourierApplyDto,
  CourierDecisionDto,
  CourierUpdateDto,
  CreateDeliveryDto,
  DeliverDto,
  ListCouriersDto,
  ListDeliveriesDto,
  LocationDto,
  NoteDto,
} from './dto/deliveries.dto';

@ApiTags('Livreurs')
@Controller('couriers')
export class CouriersController {
  constructor(private readonly couriers: CouriersService) {}

  @Public()
  @Get()
  list(@Query() q: ListCouriersDto) {
    return this.couriers.list(q);
  }

  @ApiBearerAuth()
  @Post('apply')
  apply(@CurrentUser() user: AuthUser, @Body() dto: CourierApplyDto) {
    return this.couriers.apply(user, dto);
  }

  @ApiBearerAuth()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.couriers.me(user.id);
  }

  @ApiBearerAuth()
  @Patch('me')
  update(@CurrentUser() user: AuthUser, @Body() dto: CourierUpdateDto) {
    return this.couriers.updateMe(user.id, dto);
  }

  @ApiBearerAuth()
  @Patch('me/availability')
  availability(@CurrentUser() user: AuthUser, @Body() dto: AvailabilityDto) {
    return this.couriers.setAvailability(user.id, dto.isAvailable);
  }

  @Public()
  @Get(':id')
  one(@Param('id') id: string) {
    return this.couriers.one(id);
  }
}

@ApiTags('Livraisons')
@ApiBearerAuth()
@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly deliveries: DeliveriesService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateDeliveryDto) {
    return this.deliveries.create(user, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListDeliveriesDto) {
    return this.deliveries.list(user, q);
  }

  /** Courses disponibles pour le livreur connecté (sa zone + demandes directes). */
  @Get('available')
  available(@CurrentUser() user: AuthUser, @Query() q: PaginationDto) {
    return this.deliveries.available(user, q.page, q.limit);
  }

  @Get(':id')
  one(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deliveries.one(user, id);
  }

  @Post(':id/accept')
  accept(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AcceptDeliveryDto) {
    return this.deliveries.accept(user, id, dto.fee);
  }

  @Post(':id/decline')
  @SkipPhoneCheck()
  decline(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deliveries.decline(user, id);
  }

  @Post(':id/pickup')
  @SkipPhoneCheck()
  pickup(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deliveries.pickup(user, id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':id/deliver')
  @SkipPhoneCheck()
  deliver(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DeliverDto) {
    return this.deliveries.deliver(user, id, dto.code);
  }

  @Post(':id/fail')
  @SkipPhoneCheck()
  fail(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: NoteDto) {
    return this.deliveries.fail(user, id, dto.note);
  }

  @Post(':id/cancel')
  @SkipPhoneCheck()
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: NoteDto) {
    return this.deliveries.cancel(user, id, dto.note);
  }

  @Post(':id/location')
  @SkipPhoneCheck()
  location(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: LocationDto) {
    return this.deliveries.location(user, id, dto.latitude, dto.longitude);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post(':id/resend-code')
  @SkipPhoneCheck()
  resendCode(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deliveries.resendCode(user, id);
  }
}

@ApiTags('Admin — Livreurs & livraisons')
@ApiBearerAuth()
@Controller('admin')
export class DeliveriesAdminController {
  constructor(
    private readonly couriers: CouriersService,
    private readonly deliveries: DeliveriesService,
  ) {}

  @RequirePermissions(PERMISSIONS.COURIERS_MANAGE)
  @Get('couriers')
  couriersList(@Query() q: AdminCouriersDto) {
    return this.couriers.adminList(q);
  }

  @RequirePermissions(PERMISSIONS.COURIERS_MANAGE)
  @Post('couriers/:id/decision')
  decide(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CourierDecisionDto) {
    return this.couriers.decide(user, id, dto.status, dto.reason);
  }

  @RequirePermissions(PERMISSIONS.DELIVERIES_VIEW_ALL)
  @Get('deliveries')
  deliveriesList(@Query() q: ListDeliveriesDto) {
    return this.deliveries.adminList(q);
  }
}
