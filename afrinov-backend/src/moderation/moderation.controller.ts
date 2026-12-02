import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BannedTermAction } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { AuditService } from '../audit/audit.service';
import { ModerationService } from './moderation.service';

class BannedTermDto {
  @IsString() @Length(2, 80) term: string;
  @IsEnum(BannedTermAction) action: BannedTermAction;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

@ApiTags('Admin — Termes interdits')
@ApiBearerAuth()
@Controller('admin/banned-terms')
export class ModerationAdminController {
  constructor(
    private readonly moderation: ModerationService,
    private readonly audit: AuditService,
  ) {}

  @RequirePermissions(PERMISSIONS.BANNED_TERMS_MANAGE)
  @Get()
  list() {
    return this.moderation.list();
  }

  @RequirePermissions(PERMISSIONS.BANNED_TERMS_MANAGE)
  @Post()
  async upsert(@Body() dto: BannedTermDto, @CurrentUser() user: AuthUser) {
    const row = await this.moderation.upsert(dto.term, dto.action, dto.isActive);
    await this.audit.log({ actorId: user.id, action: 'banned_term.upsert', entityType: 'BannedTerm', entityId: row.id, metadata: { ...dto } });
    return row;
  }

  @RequirePermissions(PERMISSIONS.BANNED_TERMS_MANAGE)
  @Delete(':id')
  async remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    const res = await this.moderation.remove(id);
    await this.audit.log({ actorId: user.id, action: 'banned_term.delete', entityType: 'BannedTerm', entityId: id });
    return res;
  }
}
