import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, ReqLang, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser, Lang } from '../common/types';
import { AuditService } from '../audit/audit.service';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto, UpdateCategoryDto, UpsertAttributeDto } from './dto/categories.dto';

@ApiTags('Catégories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  /** Arbre localisé avec attributs (formulaires de dépôt + filtres) et compteurs d'annonces. */
  @Public()
  @Get()
  tree(@ReqLang() lang: Lang, @Query('counts') counts?: string) {
    return this.categories.tree(lang, counts !== 'false');
  }

  @Public()
  @Get(':slug')
  detail(@Param('slug') slug: string, @ReqLang() lang: Lang) {
    return this.categories.detail(slug, lang);
  }
}

@ApiTags('Admin — Catégories')
@ApiBearerAuth()
@Controller('admin/categories')
export class CategoriesAdminController {
  constructor(
    private readonly categories: CategoriesService,
    private readonly audit: AuditService,
  ) {}

  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE)
  @Get()
  list() {
    return this.categories.adminList();
  }

  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE)
  @Post()
  async create(@Body() dto: CreateCategoryDto, @CurrentUser() user: AuthUser) {
    const row = await this.categories.create(dto);
    await this.audit.log({ actorId: user.id, action: 'category.create', entityType: 'Category', entityId: row.id });
    return row;
  }

  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE)
  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateCategoryDto, @CurrentUser() user: AuthUser) {
    const row = await this.categories.update(id, dto);
    await this.audit.log({ actorId: user.id, action: 'category.update', entityType: 'Category', entityId: id, metadata: { ...dto } });
    return row;
  }

  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE)
  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    const res = await this.categories.remove(id);
    await this.audit.log({ actorId: user.id, action: 'category.delete', entityType: 'Category', entityId: id });
    return res;
  }

  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE)
  @Put(':id/attributes')
  async upsertAttribute(@Param('id') id: string, @Body() dto: UpsertAttributeDto, @CurrentUser() user: AuthUser) {
    const row = await this.categories.upsertAttribute(id, dto);
    await this.audit.log({ actorId: user.id, action: 'category.attribute.upsert', entityType: 'Category', entityId: id, metadata: { key: dto.key } });
    return row;
  }

  @RequirePermissions(PERMISSIONS.CATEGORIES_MANAGE)
  @Delete(':id/attributes/:key')
  async removeAttribute(@Param('id') id: string, @Param('key') key: string, @CurrentUser() user: AuthUser) {
    const res = await this.categories.removeAttribute(id, key);
    await this.audit.log({ actorId: user.id, action: 'category.attribute.delete', entityType: 'Category', entityId: id, metadata: { key } });
    return res;
  }
}
