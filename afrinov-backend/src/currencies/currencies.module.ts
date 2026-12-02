import { Global, Module } from '@nestjs/common';
import { CurrenciesAdminController, CurrenciesController } from './currencies.controller';
import { CurrenciesService } from './currencies.service';

@Global()
@Module({
  controllers: [CurrenciesController, CurrenciesAdminController],
  providers: [CurrenciesService],
  exports: [CurrenciesService],
})
export class CurrenciesModule {}
