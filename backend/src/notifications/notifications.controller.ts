import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, Length } from 'class-validator';
import { AllowUnverified, CurrentUser, RequirePermissions, SkipPhoneCheck } from '../common/decorators';
import { PaginationDto } from '../common/dto/pagination.dto';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from './notifications.service';

class ListNotificationsDto extends PaginationDto {
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  unreadOnly?: boolean;
}

class PushTokenDto {
  @IsString() @Length(10, 255) token: string;
  @IsIn(['android', 'ios', 'web']) platform: string;
}

class BroadcastDto {
  @IsObject() title: Record<string, string>;
  @IsObject() body: Record<string, string>;
  @IsOptional() @IsString() @Length(2, 2) countryCode?: string;
  /** Envoyer aussi en push sur les téléphones (par défaut : oui). */
  @IsOptional() @IsBoolean() push?: boolean;
}

@ApiTags('Notifications')
@ApiBearerAuth()
@AllowUnverified()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: ListNotificationsDto) {
    return this.notifications.list(user.id, q.page, q.limit, q.unreadOnly);
  }

  @Get('unread-count')
  unread(@CurrentUser() user: AuthUser) {
    return this.notifications.unreadCount(user.id);
  }

  @Post(':id/read')
  @SkipPhoneCheck()
  read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.notifications.markRead(user.id, id);
  }

  @Post('read-all')
  @SkipPhoneCheck()
  readAll(@CurrentUser() user: AuthUser) {
    return this.notifications.markAllRead(user.id);
  }

  @Post('push-tokens')
  @SkipPhoneCheck()
  registerToken(@CurrentUser() user: AuthUser, @Body() dto: PushTokenDto) {
    return this.notifications.registerPushToken(user.id, dto.token, dto.platform);
  }

  @Delete('push-tokens/:token')
  removeToken(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    return this.notifications.removePushToken(user.id, token);
  }
}

@ApiTags('Admin — Notifications')
@ApiBearerAuth()
@Controller('admin/notifications')
export class NotificationsAdminController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  @RequirePermissions(PERMISSIONS.NOTIFICATIONS_BROADCAST)
  @Post('broadcast')
  async broadcast(@Body() dto: BroadcastDto, @CurrentUser() user: AuthUser) {
    const res = await this.notifications.broadcast(dto);
    await this.audit.log({ actorId: user.id, action: 'notification.broadcast', entityType: 'Notification', metadata: { ...dto, ...res } });
    return res;
  }
}
