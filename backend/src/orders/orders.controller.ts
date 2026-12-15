import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions, SkipPhoneCheck } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { OrdersService } from './orders.service';
import { AcceptOrderDto, AdminEscrowDto, AdminOrdersDto, EscrowReferenceDto, AdminOrderStatusDto, CreateOrderDto, HandoverDto, ListOrdersDto, PayOrderDto, PaymentUpdateDto, ReasonDto } from './dto/orders.dto';

@ApiTags('Commandes')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrderDto) {
    return this.orders.create(user, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListOrdersDto) {
    return this.orders.list(user, q);
  }

  @Get(':id')
  one(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.one(user, id);
  }

  @Post(':id/accept')
  accept(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AcceptOrderDto) {
    return this.orders.accept(user, id, dto);
  }

  @Post(':id/reject')
  @SkipPhoneCheck()
  reject(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReasonDto) {
    return this.orders.reject(user, id, dto.reason);
  }

  @Post(':id/cancel')
  @SkipPhoneCheck()
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReasonDto) {
    return this.orders.cancel(user, id, dto.reason);
  }

  @Post(':id/ship')
  @SkipPhoneCheck()
  ship(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.ship(user, id);
  }

  @Post(':id/delivered')
  @SkipPhoneCheck()
  delivered(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.markDelivered(user, id);
  }

  @Post(':id/confirm')
  @SkipPhoneCheck()
  confirm(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.confirm(user, id);
  }

  @Post(':id/dispute')
  @SkipPhoneCheck()
  dispute(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReasonDto) {
    return this.orders.dispute(user, id, dto.reason);
  }

  /** Achat protégé : l'acheteur paie en ligne ; Occa’Z Market garde les fonds jusqu'à la réception. */
  @Post(':id/pay')
  @SkipPhoneCheck()
  pay(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: PayOrderDto) {
    return this.orders.payOnline(user, id, dto);
  }

  /** Paiement depuis l'étranger : l'acheteur récupère son code de remise des clés / du bien. */
  @Get(':id/handover')
  handover(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.handoverInfo(user, id);
  }

  /** Le vendeur saisit le code donné par l'acheteur : la remise est prouvée. */
  @Post(':id/handover')
  @SkipPhoneCheck()
  confirmHandover(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: HandoverDto) {
    return this.orders.confirmHandover(user, id, dto.code);
  }

  @Patch(':id/payment')
  payment(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: PaymentUpdateDto) {
    return this.orders.updatePayment(user, id, dto);
  }
}

@ApiTags('Admin — Commandes')
@ApiBearerAuth()
@Controller('admin/orders')
export class OrdersAdminController {
  constructor(private readonly orders: OrdersService) {}

  @RequirePermissions(PERMISSIONS.ORDERS_VIEW_ALL)
  @Get()
  list(@Query() q: AdminOrdersDto) {
    return this.orders.adminList(q);
  }

  @RequirePermissions(PERMISSIONS.ORDERS_VIEW_ALL, PERMISSIONS.PROMOTIONS_MANAGE)
  @Patch(':id/status')
  status(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AdminOrderStatusDto) {
    return this.orders.adminSetStatus(user, id, dto.status, dto.note);
  }
}

@ApiTags('Admin — Achats protégés')
@ApiBearerAuth()
@Controller('admin/escrow')
export class EscrowAdminController {
  constructor(private readonly orders: OrdersService) {}

  @RequirePermissions(PERMISSIONS.ORDERS_VIEW_ALL)
  @Get()
  list(@Query() q: AdminEscrowDto) {
    return this.orders.adminEscrow(q);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post(':id/payout')
  payout(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: EscrowReferenceDto) {
    return this.orders.adminPayout(user, id, dto.reference);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post(':id/refund')
  refund(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: EscrowReferenceDto) {
    return this.orders.adminRefund(user, id, dto.reference);
  }
}
