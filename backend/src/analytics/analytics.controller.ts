import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, IsObject, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { CurrentUser, Public, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { AnalyticsService } from './analytics.service';

class EventDto {
  @IsString() @Matches(/^[a-z0-9_.]{2,60}$/) name: string;
  @IsOptional() @IsObject() props?: Record<string, unknown>;
}

class EventsDto {
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => EventDto) events: EventDto[];
  @IsOptional() @IsString() @MaxLength(64) anonId?: string;
  @IsOptional() @IsString() @MaxLength(12) platform?: string;
}

class FunnelDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90) days?: number;
}

@ApiTags('Analytics')
@Controller()
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  /** Lot d'événements envoyé par l'application (connecté ou non). */
  @Public()
  @HttpCode(202)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('events')
  async ingest(@CurrentUser() user: AuthUser | undefined, @Body() dto: EventsDto) {
    // « server_error » est réservé à l'API : sinon n'importe qui remplirait le tableau des pannes avec de faux messages
    await this.analytics.record(dto.events.filter((e) => e.name !== 'server_error'), { userId: user?.id, anonId: dto.anonId, platform: dto.platform });
    return { ok: true };
  }

  @ApiBearerAuth()
  @RequirePermissions(PERMISSIONS.DASHBOARD_VIEW)
  @Get('admin/analytics/funnel')
  funnel(@Query() q: FunnelDto) {
    return this.analytics.funnel(q.days ?? 30);
  }
}
