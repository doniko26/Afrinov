import { Body, Controller, Delete, Get, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, SkipPhoneCheck } from '../common/decorators';
import type { AuthUser } from '../common/types';
import { CreateRentalBlockDto, CreateRentalBookingDto, MyRentalsDto, QuoteQueryDto, RentalReasonDto, UpsertRentalOfferDto } from './dto/rentals.dto';
import { RentalsService } from './rentals.service';

/** Location de véhicules : conditions, calendrier, devis et réservations. */
@ApiTags('Location de véhicules')
@Controller()
export class RentalsController {
  constructor(private readonly rentals: RentalsService) {}

  // --- public : tarifs, calendrier, devis
  @Public()
  @Get('listings/:id/rental')
  offer(@Param('id') id: string) {
    return this.rentals.publicOffer(id);
  }

  @Public()
  @Get('listings/:id/rental/quote')
  quote(@Param('id') id: string, @Query() q: QuoteQueryDto) {
    return this.rentals.quote(id, q);
  }

  // --- propriétaire
  @ApiBearerAuth()
  @Get('listings/:id/rental/manage')
  @SkipPhoneCheck()
  manage(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.rentals.ownerOffer(user, id);
  }

  @ApiBearerAuth()
  @Put('listings/:id/rental')
  @SkipPhoneCheck()
  save(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpsertRentalOfferDto) {
    return this.rentals.upsertOffer(user, id, dto);
  }

  @ApiBearerAuth()
  @Post('listings/:id/rental/blocks')
  @SkipPhoneCheck()
  addBlock(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateRentalBlockDto) {
    return this.rentals.addBlock(user, id, dto);
  }

  @ApiBearerAuth()
  @Delete('rental-blocks/:blockId')
  @SkipPhoneCheck()
  removeBlock(@CurrentUser() user: AuthUser, @Param('blockId') blockId: string) {
    return this.rentals.removeBlock(user, blockId);
  }

  // --- locataire
  @ApiBearerAuth()
  @Post('listings/:id/rental/bookings')
  book(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateRentalBookingDto) {
    return this.rentals.book(user, id, dto);
  }

  @ApiBearerAuth()
  @Get('rentals')
  @SkipPhoneCheck()
  mine(@CurrentUser() user: AuthUser, @Query() q: MyRentalsDto) {
    return this.rentals.mine(user, q.role);
  }

  @ApiBearerAuth()
  @Get('rentals/pending-count')
  @SkipPhoneCheck()
  pending(@CurrentUser() user: AuthUser) {
    return this.rentals.pendingCount(user);
  }

  @ApiBearerAuth()
  @Get('rentals/:id')
  @SkipPhoneCheck()
  one(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.rentals.one(user, id);
  }

  @ApiBearerAuth()
  @Post('rentals/:id/accept')
  @SkipPhoneCheck()
  accept(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.rentals.accept(user, id);
  }

  @ApiBearerAuth()
  @Post('rentals/:id/decline')
  @SkipPhoneCheck()
  decline(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RentalReasonDto) {
    return this.rentals.decline(user, id, dto.reason);
  }

  @ApiBearerAuth()
  @Post('rentals/:id/cancel')
  @SkipPhoneCheck()
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RentalReasonDto) {
    return this.rentals.cancel(user, id, dto.reason);
  }

  @ApiBearerAuth()
  @Post('rentals/:id/complete')
  @SkipPhoneCheck()
  complete(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.rentals.complete(user, id);
  }
}
