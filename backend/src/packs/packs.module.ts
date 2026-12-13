import { Global, Module } from '@nestjs/common';
import { DiasporaService } from './diaspora.service';
import { DiasporaController, PacksAdminController, PacksController, PayoutAccountsController } from './packs.controller';
import { PacksService } from './packs.service';

@Global()
@Module({
  controllers: [PacksAdminController, DiasporaController, PayoutAccountsController, PacksController],
  providers: [PacksService, DiasporaService],
  exports: [PacksService, DiasporaService],
})
export class PacksModule {}
