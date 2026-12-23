import { Body, Controller, Delete, Get, Param, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, SkipPhoneCheck } from '../common/decorators';
import type { AuthUser } from '../common/types';
import { LinkGoParcelDto } from './go-bridge.dto';
import { GoBridgeService } from './go-bridge.service';

@ApiTags("Pont Occa'Z GO")
@ApiBearerAuth()
@Controller('orders/:id/go-parcel')
export class GoBridgeController {
  constructor(private readonly bridge: GoBridgeService) {}

  @SkipPhoneCheck()
  @Get()
  view(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.bridge.view(user, id);
  }

  @Put()
  link(@Param('id') id: string, @Body() dto: LinkGoParcelDto, @CurrentUser() user: AuthUser) {
    return this.bridge.link(user, id, dto.trackingNumber);
  }

  @Delete()
  unlink(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.bridge.unlink(user, id);
  }
}

/** Proposition « Faire livrer avec Occa'Z GO » pour une commande (acheteur) : éligibilité intelligente + informations du colis. */
@ApiTags("Pont Occa'Z GO")
@ApiBearerAuth()
@Controller('orders/:id/go-delivery')
export class GoDeliveryController {
  constructor(private readonly bridge: GoBridgeService) {}

  @SkipPhoneCheck()
  @Get()
  offer(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.bridge.deliveryOffer(user, id);
  }
}
