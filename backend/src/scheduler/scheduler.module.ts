import { Module } from '@nestjs/common';
import { ListingsModule } from '../listings/listings.module';
import { OrdersModule } from '../orders/orders.module';
import { PromotionsModule } from '../promotions/promotions.module';
import { ProsModule } from '../pros/pros.module';
import { SchedulerService } from './scheduler.service';

@Module({ imports: [ListingsModule, OrdersModule, PromotionsModule, ProsModule], providers: [SchedulerService] })
export class SchedulerModule {}
