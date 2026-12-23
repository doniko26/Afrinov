import { Module } from '@nestjs/common';
import { EscrowAdminController, OrdersAdminController, OrdersController } from './orders.controller';
import { GoBridgeModule } from '../go-bridge/go-bridge.module';
import { OrdersService } from './orders.service';

@Module({ imports: [GoBridgeModule], controllers: [OrdersController, OrdersAdminController, EscrowAdminController], providers: [OrdersService], exports: [OrdersService] })
export class OrdersModule {}
