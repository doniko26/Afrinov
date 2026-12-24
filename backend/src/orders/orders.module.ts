import { Module } from '@nestjs/common';
import { EscrowAdminController, OrdersAdminController, OrdersController } from './orders.controller';
import { GoBridgeModule } from '../go-bridge/go-bridge.module';
import { OrdersService } from './orders.service';
import { DepositsService } from './deposits.service';

@Module({ imports: [GoBridgeModule], controllers: [OrdersController, OrdersAdminController, EscrowAdminController], providers: [OrdersService, DepositsService], exports: [OrdersService, DepositsService] })
export class OrdersModule {}
