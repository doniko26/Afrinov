import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor, FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { AllowUnverified, CurrentUser, Public } from '../common/decorators';
import type { AuthUser } from '../common/types';
import { documentUpload, imageUpload } from '../storage/upload.options';
import { IdentityDto, UpdateMeDto, UpsertShopDto } from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('Mon compte')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @AllowUnverified()
  @Get()
  me(@CurrentUser() user: AuthUser) {
    return this.users.me(user.id, user.permissions);
  }

  @AllowUnverified()
  @Patch()
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto) {
    return this.users.updateMe(user.id, dto);
  }

  @AllowUnverified()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', imageUpload(1)))
  @Post('avatar')
  avatar(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.users.updateAvatar(user.id, file);
  }

  @AllowUnverified()
  @Delete()
  deleteMe(@CurrentUser() user: AuthUser) {
    return this.users.deleteMe(user.id);
  }

  @Get('activity')
  activity(@CurrentUser() user: AuthUser) {
    return this.users.myActivity(user.id);
  }

  @Get('stats')
  stats(@CurrentUser() user: AuthUser) {
    return this.users.myStats(user.id);
  }

  @Put('shop')
  shop(@CurrentUser() user: AuthUser, @Body() dto: UpsertShopDto) {
    return this.users.upsertShop(user.id, dto);
  }

  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', imageUpload(1)))
  @Post('shop/logo')
  shopLogo(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.users.shopLogo(user.id, file, 'logo');
  }

  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', imageUpload(1)))
  @Post('shop/banner')
  shopBanner(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.users.shopLogo(user.id, file, 'banner');
  }

  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'front', maxCount: 1 },
        { name: 'back', maxCount: 1 },
        { name: 'selfie', maxCount: 1 },
      ],
      documentUpload,
    ),
  )
  @Post('identity')
  identity(
    @CurrentUser() user: AuthUser,
    @Body() dto: IdentityDto,
    @UploadedFiles() files: { front?: Express.Multer.File[]; back?: Express.Multer.File[]; selfie?: Express.Multer.File[] },
  ) {
    return this.users.submitIdentity(user.id, dto, files ?? {});
  }

  @Get('blocked')
  blocked(@CurrentUser() user: AuthUser) {
    return this.users.blockedList(user.id);
  }
}

@ApiTags('Utilisateurs')
@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Public()
  @Get('users/:id')
  profile(@Param('id') id: string) {
    return this.users.publicProfile(id);
  }

  @Public()
  @Get('shops/:slug')
  shop(@Param('slug') slug: string) {
    return this.users.shopBySlug(slug);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Post('users/:id/block')
  block(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.block(user.id, id);
  }

  @ApiBearerAuth()
  @AllowUnverified()
  @Delete('users/:id/block')
  unblock(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.unblock(user.id, id);
  }
}
