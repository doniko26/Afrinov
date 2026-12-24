import { Module } from '@nestjs/common';
import { EscrowAdminController, OrdersAdminController, OrdersController } from './orders.controller';
import { GoBridgeModule } from '../go-bridge/go-bridge.module';
import { OrdersService } from './orders.service';
import { DepositsService } from './deposits.service';
import { InspectionsService } from './inspections.service';

@Module({ imports: [GoBridgeModule], controllers: [OrdersController, OrdersAdminController, EscrowAdminController], providers: [OrdersService, DepositsService, InspectionsService], exports: [OrdersService, DepositsService, InspectionsService] })
export class OrdersModule {}
