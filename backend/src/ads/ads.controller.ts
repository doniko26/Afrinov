import { Throttle } from '@nestjs/throttler';
import { Body, Controller, Delete, Get, Param, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { imageUpload } from '../storage/upload.options';
import { AdsService } from './ads.service';
import { AdminAdsDto, AdsQueryDto, CreateMyAdDto, RejectAdDto, UpsertAdDto } from './ads.dto';

@ApiTags('Publicités')
@Controller('ads')
export class AdsController {
  constructor(private readonly ads: AdsService) {}

  @Public()
  @Get()
  serve(@Query() q: AdsQueryDto) {
    return this.ads.serve(q.placement, q.country);
  }

  @ApiBearerAuth()
  @Get('mine')
  mine(@CurrentUser() user: AuthUser) {
    return this.ads.mine(user.id);
  }

  /** Un annonceur achète une bannière depuis l'application (le staff contrôle le visuel avant diffusion). */
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('image', imageUpload(1)))
  @Post('mine')
  createMine(@CurrentUser() user: AuthUser, @Body() dto: CreateMyAdDto, @UploadedFile() image?: Express.Multer.File) {
    return this.ads.createMine(user, dto, image);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(':id/click')
  click(@Param('id') id: string) {
    return this.ads.click(id);
  }
}

@ApiTags('Admin — Publicités')
@ApiBearerAuth()
@Controller('admin/ads')
export class AdsAdminController {
  constructor(private readonly ads: AdsService) {}

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Get()
  list(@Query() q: AdminAdsDto) {
    return this.ads.adminList(q);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('image', imageUpload(1)))
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: UpsertAdDto, @UploadedFile() image?: Express.Multer.File) {
    return this.ads.create(user, dto, image);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('image', imageUpload(1)))
  @Put(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpsertAdDto, @UploadedFile() image?: Express.Multer.File) {
    return this.ads.update(user, id, dto, image);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post(':id/approve')
  approve(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.ads.approve(user, id);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Post(':id/reject')
  reject(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RejectAdDto) {
    return this.ads.reject(user, id, dto.reason);
  }

  @RequirePermissions(PERMISSIONS.PROMOTIONS_MANAGE)
  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.ads.remove(user, id);
  }
}
