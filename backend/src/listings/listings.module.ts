import { Module } from '@nestjs/common';
import { ListingPresenter } from './listing.presenter';
import { ListingsSearchService } from './listings-search.service';
import { ListingsService } from './listings.service';
import { SavedSearchesService } from './saved-searches.service';
import {
  ListingsAdminController,
  ListingsController,
  MeListingsController,
  SellerListingsController,
} from './listings.controller';

@Module({
  controllers: [ListingsController, MeListingsController, SellerListingsController, ListingsAdminController],
  providers: [ListingsService, ListingsSearchService, ListingPresenter, SavedSearchesService],
  exports: [ListingsService, ListingsSearchService, ListingPresenter, SavedSearchesService],
})
export class ListingsModule {}
