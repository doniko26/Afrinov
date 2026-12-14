import { PacksService } from '../packs/packs.service';
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, ReqLang, RequirePermissions, SkipPhoneCheck } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser, Lang } from '../common/types';
import { imageUpload } from '../storage/upload.options';
import { ProsService } from './pros.service';
import { ProRequestsService } from './pro-requests.service';
import { TradesService } from './trades.service';
import {
  AddTargetsDto,
  AdminListProsDto,
  BioAssistDto,
  CreateProRequestDto,
  CreateTradeDto,
  FeatureDto,
  HireDto,
  ListInboxDto,
  ListMyRequestsDto,
  ListProsDto,
  PhotoCaptionDto,
  ReasonDto,
  RespondDto,
  SetAvailabilityDto,
  UpdateTradeDto,
  UpsertProProfileDto,
} from './dto/pros.dto';

@ApiTags('Artisans & services')
@Controller('pros')
export class ProsController {
  constructor(
    private readonly pros: ProsService,
    private readonly requests: ProRequestsService,
    private readonly trades: TradesService,
    private readonly packs: PacksService,
  ) {}

  // ---------------------------------------------------------------- catalogue & annuaire (public)
  /** Métiers regroupés (Bâtiment, Auto…) avec le nombre de fiches publiées. */
  @Public()
  @Get('trades')
  async tradeTree(@ReqLang() lang: Lang, @Query('countryCode') countryCode?: string, @Query('cityId') cityId?: string, @CurrentUser() user?: AuthUser) {
    // les compteurs suivent la même règle que l'annuaire : un compte lié à un pays ne compte que ce pays
    return this.trades.tree(lang, (await this.packs.userLock(user?.id)) ?? countryCode, cityId);
  }

  @Public()
  @Get()
  list(@Query() q: ListProsDto, @ReqLang() lang: Lang, @CurrentUser() user?: AuthUser) {
    return this.pros.list(q, lang, user?.id);
  }

  // ---------------------------------------------------------------- ma fiche
  @ApiBearerAuth()
  @Get('me')
  mine(@CurrentUser() user: AuthUser, @ReqLang() lang: Lang) {
    return this.pros.mine(user, lang);
  }

  @ApiBearerAuth()
  @Put('me')
  upsert(@CurrentUser() user: AuthUser, @Body() dto: UpsertProProfileDto, @ReqLang() lang: Lang) {
    return this.pros.upsert(user, dto, lang);
  }

  @ApiBearerAuth()
  @Delete('me')
  removeMine(@CurrentUser() user: AuthUser) {
    return this.pros.remove(user);
  }

  @ApiBearerAuth()
  @Post('me/publish')
  publish(@CurrentUser() user: AuthUser, @ReqLang() lang: Lang) {
    return this.pros.publish(user, lang);
  }

  @ApiBearerAuth()
  @Post('me/pause')
  @SkipPhoneCheck()
  pause(@CurrentUser() user: AuthUser, @ReqLang() lang: Lang) {
    return this.pros.pause(user, lang);
  }

  @ApiBearerAuth()
  @Post('me/resume')
  resume(@CurrentUser() user: AuthUser, @ReqLang() lang: Lang) {
    return this.pros.resume(user, lang);
  }

  @ApiBearerAuth()
  @Patch('me/availability')
  availability(@CurrentUser() user: AuthUser, @Body() dto: SetAvailabilityDto, @ReqLang() lang: Lang) {
    return this.pros.setAvailability(user, dto.availability, dto.availabilityNote, lang);
  }

  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', 10, imageUpload(10)))
  @Post('me/photos')
  addPhotos(@CurrentUser() user: AuthUser, @UploadedFiles() files?: Express.Multer.File[]) {
    return this.pros.addPhotos(user, files);
  }

  @ApiBearerAuth()
  @Patch('me/photos/:photoId')
  updatePhoto(@CurrentUser() user: AuthUser, @Param('photoId') photoId: string, @Body() dto: PhotoCaptionDto) {
    return this.pros.updatePhoto(user, photoId, dto.caption);
  }

  @ApiBearerAuth()
  @Delete('me/photos/:photoId')
  removePhoto(@CurrentUser() user: AuthUser, @Param('photoId') photoId: string) {
    return this.pros.removePhoto(user, photoId);
  }

  /** Assistant : propose un titre et une présentation à partir du métier, de l'expérience et des compétences. */
  @ApiBearerAuth()
  @Post('me/assist/bio')
  assistBio(@CurrentUser() user: AuthUser, @Body() dto: BioAssistDto, @ReqLang() lang: Lang) {
    return this.pros.assistBio(user, dto, lang);
  }

  // ---------------------------------------------------------------- demandes du client
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FilesInterceptor('files', 4, imageUpload(4)))
  @Post('requests/photos')
  requestPhotos(@CurrentUser() user: AuthUser, @UploadedFiles() files?: Express.Multer.File[]) {
    return this.requests.uploadPhotos(user, files);
  }

  /** Envoie la demande à plusieurs artisans à la fois. */
  @ApiBearerAuth()
  @Post('requests')
  createRequest(@CurrentUser() user: AuthUser, @Body() dto: CreateProRequestDto, @ReqLang() lang: Lang) {
    return this.requests.create(user, dto, lang);
  }

  @ApiBearerAuth()
  @Get('requests/mine')
  myRequests(@CurrentUser() user: AuthUser, @Query() q: ListMyRequestsDto, @ReqLang() lang: Lang) {
    return this.requests.myRequests(user, q, lang);
  }

  @ApiBearerAuth()
  @Get('requests/:id')
  requestDetail(@CurrentUser() user: AuthUser, @Param('id') id: string, @ReqLang() lang: Lang) {
    return this.requests.clientDetail(user.id, id, lang);
  }

  @ApiBearerAuth()
  @Get('requests/:id/suggestions')
  suggestions(@CurrentUser() user: AuthUser, @Param('id') id: string, @ReqLang() lang: Lang) {
    return this.requests.suggestions(user, id, lang);
  }

  @ApiBearerAuth()
  @Post('requests/:id/targets')
  addTargets(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AddTargetsDto, @ReqLang() lang: Lang) {
    return this.requests.addTargets(user, id, dto, lang);
  }

  @ApiBearerAuth()
  @Post('requests/:id/hire')
  hire(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: HireDto, @ReqLang() lang: Lang) {
    return this.requests.hire(user, id, dto.targetId, lang);
  }

  @ApiBearerAuth()
  @Post('requests/:id/cancel')
  @SkipPhoneCheck()
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string, @ReqLang() lang: Lang) {
    return this.requests.cancel(user, id, lang);
  }

  // ---------------------------------------------------------------- boîte de réception de l'artisan
  @ApiBearerAuth()
  @Get('inbox')
  inbox(@CurrentUser() user: AuthUser, @Query() q: ListInboxDto, @ReqLang() lang: Lang) {
    return this.requests.inbox(user, q, lang);
  }

  @ApiBearerAuth()
  @Get('inbox/:id')
  inboxDetail(@CurrentUser() user: AuthUser, @Param('id') id: string, @ReqLang() lang: Lang) {
    return this.requests.inboxDetail(user, id, lang);
  }

  @ApiBearerAuth()
  @Post('inbox/:id/respond')
  respond(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RespondDto, @ReqLang() lang: Lang) {
    return this.requests.respond(user, id, dto, lang);
  }

  // ---------------------------------------------------------------- fiche publique (toujours en dernier : :id capture tout)
  @Public()
  @Get(':id')
  detail(@Param('id') id: string, @ReqLang() lang: Lang, @CurrentUser() user?: AuthUser) {
    return this.pros.detail(id, lang, user);
  }
}

@ApiTags('Admin — Artisans')
@ApiBearerAuth()
@Controller('admin/pros')
export class ProsAdminController {
  constructor(private readonly pros: ProsService) {}

  @RequirePermissions(PERMISSIONS.PROS_MODERATE)
  @Get()
  list(@Query() q: AdminListProsDto) {
    return this.pros.adminList(q);
  }

  @RequirePermissions(PERMISSIONS.PROS_MODERATE)
  @Post(':id/approve')
  approve(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.pros.approve(actor, id);
  }

  @RequirePermissions(PERMISSIONS.PROS_MODERATE)
  @Post(':id/reject')
  reject(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() dto: ReasonDto) {
    return this.pros.reject(actor, id, dto.reason);
  }

  @RequirePermissions(PERMISSIONS.PROS_MODERATE)
  @Post(':id/suspend')
  suspend(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() dto: ReasonDto) {
    return this.pros.suspend(actor, id, dto.reason);
  }

  @RequirePermissions(PERMISSIONS.PROS_MODERATE)
  @Post(':id/feature')
  feature(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() dto: FeatureDto) {
    return this.pros.feature(actor, id, dto.days);
  }
}

@ApiTags('Admin — Métiers')
@ApiBearerAuth()
@Controller('admin/trades')
export class TradesAdminController {
  constructor(private readonly trades: TradesService) {}

  @RequirePermissions(PERMISSIONS.TRADES_MANAGE)
  @Get()
  list() {
    return this.trades.adminList();
  }

  @RequirePermissions(PERMISSIONS.TRADES_MANAGE)
  @Post()
  create(@CurrentUser() actor: AuthUser, @Body() dto: CreateTradeDto) {
    return this.trades.create(actor, dto);
  }

  @RequirePermissions(PERMISSIONS.TRADES_MANAGE)
  @Patch(':id')
  update(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() dto: UpdateTradeDto) {
    return this.trades.update(actor, id, dto);
  }

  @RequirePermissions(PERMISSIONS.TRADES_MANAGE)
  @Delete(':id')
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.trades.remove(actor, id);
  }
}
