import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { ReportsService } from './reports.service';
import { AdminReportsDto, CreateReportDto, HandleReportDto } from './dto/reports.dto';

@ApiTags('Signalements')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReportDto) {
    return this.reports.create(user, dto);
  }
}

@ApiTags('Admin — Signalements')
@ApiBearerAuth()
@Controller('admin/reports')
export class ReportsAdminController {
  constructor(private readonly reports: ReportsService) {}

  @RequirePermissions(PERMISSIONS.REPORTS_VIEW)
  @Get()
  list(@Query() q: AdminReportsDto) {
    return this.reports.adminList(q);
  }

  @RequirePermissions(PERMISSIONS.REPORTS_HANDLE)
  @Patch(':id')
  handle(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: HandleReportDto) {
    return this.reports.handle(user, id, dto.status, dto.resolution);
  }
}
