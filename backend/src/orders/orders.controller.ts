import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequirePermissions, SkipPhoneCheck } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { OrdersService } from './orders.service';
import { DepositsService } from './deposits.service';
import { InspectionsService } from './inspections.service';
import { imageUpload } from '../storage/upload.options';
import { AcceptOrderDto, AdminEscrowDto, AdminOrdersDto, EscrowReferenceDto, AdminOrderStatusDto, CreateOrderDto, HandoverDto, ListOrdersDto, PayOrderDto, PaymentUpdateDto, ReasonDto, DepositClaimDto, DepositContestDto, DepositDecisionDto, InspectionPhotoDto } from './dto/orders.dto';

@ApiTags('Commandes')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly deposits: DepositsService,
    private readonly inspections: InspectionsService,
  ) {}

  // ---- état des lieux (photos privées : parties et équipe)
  @Get(':id/inspection')
  inspection(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.inspections.list(user, id);
  }

  @ApiConsumes('multipart/form-data')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', imageUpload(1)))
  @Post(':id/inspection')
  @SkipPhoneCheck()
  inspectionAdd(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: InspectionPhotoDto, @UploadedFile() file?: Express.Multer.File) {
    return this.inspections.add(user, id, dto.phase, file, dto.zone);
  }

  @Delete(':id/inspection/:photoId')
  @SkipPhoneCheck()
  inspectionRemove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('photoId') photoId: string) {
    return this.inspections.remove(user, id, photoId);
  }

  // ---- caution de location (propriétaire : rendre / retenir ; locataire : accepter / contester)
  @Post(':id/deposit/release')
  @SkipPhoneCheck()
  depositRelease(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deposits.release(user, id);
  }

  @Post(':id/deposit/claim')
  @SkipPhoneCheck()
  depositClaim(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DepositClaimDto) {
    return this.deposits.claim(user, id, dto.amount, dto.reason);
  }

  @Post(':id/deposit/accept')
  @SkipPhoneCheck()
  depositAccept(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deposits.accept(user, id);
  }

  @Post(':id/deposit/contest')
  @SkipPhoneCheck()
  depositContest(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DepositContestDto) {
    return this.deposits.contest(user, id, dto.note);
  }

  @Post(':id/deposit/returned')
  @SkipPhoneCheck()
  depositReturned(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.deposits.declareReturn(user, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateOrderDto) {
    return this.orders.create(user, dto);
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListOrdersDto) {
    return this.orders.list(user, q);
  }

  @Get('pending-count')
  pendingCount(@CurrentUser() user: AuthUser) {
    return this.orders.pendingCount(user.id);
  }

  @Get(':id')
  one(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.one(user, id);
  }

  @Post(':id/conversation')
  @SkipPhoneCheck()
  conversation(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.orders.conversationFor(user, id);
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
  constructor(
    private readonly orders: OrdersService,
    private readonly deposits: DepositsService,
  ) {}

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post(':id/deposit/decide')
  depositDecide(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DepositDecisionDto) {
    return this.deposits.decide(user, id, dto.retained, dto.note);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post(':id/deposit/settle')
  depositSettle(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: EscrowReferenceDto) {
    return this.deposits.settle(user, id, dto.reference);
  }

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
