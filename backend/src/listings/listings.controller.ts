import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiHeader, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AllowUnverified, CurrentUser, Public, ReqCurrency, ReqLang, RequirePermissions, SkipPhoneCheck } from '../common/decorators';
import { PaginationDto } from '../common/dto/pagination.dto';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser, Lang } from '../common/types';
import { clientIp } from '../common/utils/request-context';
import { imageUpload } from '../storage/upload.options';
import { ListingsSearchService } from './listings-search.service';
import { ListingsService } from './listings.service';
import { SavedSearchesService } from './saved-searches.service';
import {
  AdminListingsDto,
  CreateListingDto,
  ImageUploadDto,
  ModerationDto,
  MyListingsDto,
  ReorderImagesDto,
  SavedSearchDto,
  SearchListingsDto,
  UpdateSavedSearchDto,
  UpdateImageDto,
  UpdateListingDto,
} from './dto/listings.dto';

@ApiTags('Annonces')
@ApiHeader({ name: 'x-lang', required: false, description: 'fr | en | pt' })
@ApiHeader({ name: 'x-currency', required: false, description: "Devise d'affichage (XOF, GNF, NGN…)" })
@Controller('listings')
export class ListingsController {
  constructor(
    private readonly listings: ListingsService,
    private readonly searchService: ListingsSearchService,
  ) {}

  /** Recherche publique (visiteurs autorisés, comme Leboncoin). */
  @Public()
  @Get()
  search(@Query() q: SearchListingsDto, @ReqLang() lang: Lang, @ReqCurrency() currency: string | undefined, @CurrentUser() user?: AuthUser) {
    return this.searchService.search(q, { lang, currency, userId: user?.id });
  }

  @Public()
  @Get('featured')
  featured(@ReqLang() lang: Lang, @ReqCurrency() currency: string | undefined, @Query('countryCode') countryCode?: string, @CurrentUser() user?: AuthUser) {
    return this.listings.featured(lang, currency, countryCode, user?.id);
  }

  /** Plan du site (références des annonces en ligne) pour le référencement. */
  @Public()
  @Get('sitemap/all')
  sitemap() {
    return this.listings.sitemap();
  }

  /** Plan du site : pages « ville + catégorie » qui ont des annonces (aucune page vide). */
  @Public()
  @Get('sitemap/combos')
  sitemapCombos() {
    return this.listings.sitemapCombos();
  }

  /** `?preview=1` : lecture par les pages web / aperçus de partage — ne compte pas comme une vue. */
  @Public()
  @Get(':idOrRef')
  detail(@Param('idOrRef') id: string, @ReqLang() lang: Lang, @ReqCurrency() currency: string | undefined, @Req() req: Request, @Query('preview') preview?: string, @CurrentUser() user?: AuthUser) {
    return this.listings.detail(id, user, lang, currency, clientIp(req), preview !== '1');
  }

  @Public()
  @Get(':id/similar')
  similar(@Param('id') id: string, @ReqLang() lang: Lang, @ReqCurrency() currency: string | undefined, @CurrentUser() user?: AuthUser) {
    return this.listings.similar(id, lang, currency, user?.id);
  }

  /** Offres qui correspondent à ma demande (« je recherche »). */
  @ApiBearerAuth()
  @Get(':id/matches')
  matches(@CurrentUser() user: AuthUser, @Param('id') id: string, @ReqLang() lang: Lang, @ReqCurrency() currency: string | undefined) {
    return this.listings.matches(user.id, id, lang, currency);
  }

  @ApiBearerAuth()
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateListingDto, @ReqLang() lang: Lang) {
    return this.listings.create(user, dto, lang);
  }

  @ApiBearerAuth()
  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateListingDto, @ReqLang() lang: Lang) {
    return this.listings.update(user, id, dto, lang);
  }

  @ApiBearerAuth()
  @Post(':id/publish')
  publish(@CurrentUser() user: AuthUser, @Param('id') id: string, @ReqLang() lang: Lang) {
    return this.listings.publish(user, id, lang);
  }

  @ApiBearerAuth()
  @Post(':id/sold')
  @SkipPhoneCheck()
  sold(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.markSold(user, id);
  }

  @ApiBearerAuth()
  @Post(':id/renew')
  renew(@CurrentUser() user: AuthUser, @Param('id') id: string, @ReqLang() lang: Lang) {
    return this.listings.renew(user, id, lang);
  }

  @ApiBearerAuth()
  @Post(':id/archive')
  @SkipPhoneCheck()
  archive(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.archive(user, id);
  }

  @ApiBearerAuth()
  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.remove(user, id);
  }

  /** Photos (multipart "files") + étiquettes de pièces facultatives (roomLabels). */
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', 12, imageUpload(12)))
  @Post(':id/images')
  addImages(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Body() dto: ImageUploadDto,
  ) {
    return this.listings.addImages(user, id, files, dto.roomLabels);
  }

  @ApiBearerAuth()
  @Patch(':id/images/reorder')
  reorder(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReorderImagesDto) {
    return this.listings.reorderImages(user, id, dto);
  }

  @ApiBearerAuth()
  @Patch(':id/images/:imageId')
  updateImage(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('imageId') imageId: string, @Body() dto: UpdateImageDto) {
    return this.listings.updateImage(user, id, imageId, dto);
  }

  @ApiBearerAuth()
  @Delete(':id/images/:imageId')
  removeImage(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('imageId') imageId: string) {
    return this.listings.removeImage(user, id, imageId);
  }

  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':id/reveal-phone')
  revealPhone(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.revealPhone(user, id);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Post(':id/favorite')
  favorite(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.addFavorite(user.id, id);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Delete(':id/favorite')
  unfavorite(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.removeFavorite(user.id, id);
  }
}

@ApiTags('Mon compte — annonces, favoris, alertes')
@ApiBearerAuth()
@AllowUnverified()
@Controller('me')
export class MeListingsController {
  constructor(
    private readonly listings: ListingsService,
    private readonly saved: SavedSearchesService,
  ) {}

  @Get('listings')
  mine(@CurrentUser() user: AuthUser, @Query() q: MyListingsDto, @ReqLang() lang: Lang) {
    return this.listings.mine(user.id, q, lang);
  }

  @Get('favorites')
  favorites(@CurrentUser() user: AuthUser, @Query() q: PaginationDto, @ReqLang() lang: Lang, @ReqCurrency() currency?: string) {
    return this.listings.favorites(user.id, q.page, q.limit, lang, currency);
  }

  @Get('saved-searches')
  savedList(@CurrentUser() user: AuthUser) {
    return this.saved.list(user.id);
  }

  @Post('saved-searches')
  savedCreate(@CurrentUser() user: AuthUser, @Body() dto: SavedSearchDto) {
    return this.saved.create(user.id, dto);
  }

  @Patch('saved-searches/:id')
  savedUpdate(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateSavedSearchDto) {
    return this.saved.update(user.id, id, dto);
  }

  @Delete('saved-searches/:id')
  savedRemove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.saved.remove(user.id, id);
  }
}

@ApiTags('Utilisateurs')
@Controller('users')
export class SellerListingsController {
  constructor(private readonly searchService: ListingsSearchService) {}

  @Public()
  @Get(':id/listings')
  sellerListings(
    @Param('id') id: string,
    @Query() q: SearchListingsDto,
    @ReqLang() lang: Lang,
    @ReqCurrency() currency: string | undefined,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.searchService.search({ ...q, sellerId: id } as SearchListingsDto, { lang, currency, userId: user?.id });
  }
}

@ApiTags('Admin — Modération des annonces')
@ApiBearerAuth()
@Controller('admin/listings')
export class ListingsAdminController {
  constructor(private readonly listings: ListingsService) {}

  @RequirePermissions(PERMISSIONS.LISTINGS_VIEW_ALL)
  @Get()
  list(@Query() q: AdminListingsDto, @ReqLang() lang: Lang) {
    return this.listings.adminList(q, lang);
  }

  @RequirePermissions(PERMISSIONS.LISTINGS_VIEW_ALL)
  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string, @ReqLang() lang: Lang) {
    return this.listings.adminDetail(user, id, lang);
  }

  @RequirePermissions(PERMISSIONS.LISTINGS_MODERATE)
  @Post(':id/remind-draft')
  remindDraft(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.remindDraft(user, id);
  }

  @RequirePermissions(PERMISSIONS.LISTINGS_MODERATE)
  @Post(':id/approve')
  approve(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.moderate(user, id, 'approve');
  }

  @RequirePermissions(PERMISSIONS.LISTINGS_MODERATE)
  @Post(':id/reject')
  reject(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ModerationDto) {
    return this.listings.moderate(user, id, 'reject', dto.reason);
  }

  @RequirePermissions(PERMISSIONS.LISTINGS_MODERATE)
  @Post(':id/suspend')
  suspend(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ModerationDto) {
    return this.listings.moderate(user, id, 'suspend', dto.reason);
  }

  @RequirePermissions(PERMISSIONS.LISTINGS_MODERATE)
  @Post(':id/restore')
  restore(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.moderate(user, id, 'restore');
  }

  @RequirePermissions(PERMISSIONS.LISTINGS_DELETE)
  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.adminDelete(user, id);
  }
}
