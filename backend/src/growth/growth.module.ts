import { Global, Module } from '@nestjs/common';
import { GrowthController, PromoAdminController } from './growth.controller';
import { GrowthService } from './growth.service';

@Global()
@Module({ controllers: [GrowthController, PromoAdminController], providers: [GrowthService], exports: [GrowthService] })
export class GrowthModule {}
