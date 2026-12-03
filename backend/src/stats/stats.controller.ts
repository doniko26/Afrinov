import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { CurrentUser } from '../common/decorators';
import type { AuthUser } from '../common/types';
import { StatsService } from './stats.service';

class DaysDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(7) @Max(30) days?: number;
}

@ApiTags('Statistiques vendeur')
@ApiBearerAuth()
@Controller('me')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get('insights')
  mine(@CurrentUser() user: AuthUser, @Query() q: DaysDto) {
    return this.stats.mine(user, q.days ?? 7);
  }

  @Get('listings/:id/insights')
  one(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query() q: DaysDto) {
    return this.stats.forListing(user, id, q.days ?? 30);
  }
}
