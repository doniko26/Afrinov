import { Module } from '@nestjs/common';
import { PromotionsAdminController, PromotionsController } from './promotions.controller';
import { PromotionsService } from './promotions.service';

@Module({ controllers: [PromotionsController, PromotionsAdminController], providers: [PromotionsService], exports: [PromotionsService] })
export class PromotionsModule {}
