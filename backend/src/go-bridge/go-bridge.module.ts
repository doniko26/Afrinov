import { Module } from '@nestjs/common';
import { GoBridgeController, GoDeliveryController } from './go-bridge.controller';
import { GoBridgeService } from './go-bridge.service';

@Module({ controllers: [GoBridgeController, GoDeliveryController], providers: [GoBridgeService], exports: [GoBridgeService] })
export class GoBridgeModule {}
