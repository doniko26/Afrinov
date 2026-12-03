import { Module } from '@nestjs/common';
import { EscrowAdminController, OrdersAdminController, OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({ controllers: [OrdersController, OrdersAdminController, EscrowAdminController], providers: [OrdersService], exports: [OrdersService] })
export class OrdersModule {}
