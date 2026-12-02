import { Global, Module } from '@nestjs/common';
import { CategoriesAdminController, CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';

@Global()
@Module({
  controllers: [CategoriesController, CategoriesAdminController],
  providers: [CategoriesService],
  exports: [CategoriesService],
})
export class CategoriesModule {}
