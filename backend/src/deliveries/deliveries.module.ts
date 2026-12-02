import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { CouriersService } from './couriers.service';
import { CouriersController, DeliveriesAdminController, DeliveriesController } from './deliveries.controller';
import { DeliveriesService } from './deliveries.service';

@Module({
  imports: [OrdersModule],
  controllers: [CouriersController, DeliveriesController, DeliveriesAdminController],
  providers: [CouriersService, DeliveriesService],
  exports: [CouriersService, DeliveriesService],
})
export class DeliveriesModule {}
