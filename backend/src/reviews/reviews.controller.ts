import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { ReviewsService } from './reviews.service';
import { AdminReviewsDto, CreateReviewDto, HideReviewDto, ListReviewsDto, ReplyReviewDto } from './dto/reviews.dto';

@ApiTags('Avis')
@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @ApiBearerAuth()
  @Post('reviews')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReviewDto) {
    return this.reviews.create(user, dto);
  }

  @ApiBearerAuth()
  @Get('me/reviews/pending')
  pending(@CurrentUser() user: AuthUser) {
    return this.reviews.pending(user.id);
  }

  @Public()
  @Get('users/:id/reviews')
  forUser(@Param('id') id: string, @Query() q: ListReviewsDto) {
    return this.reviews.forUser(id, q);
  }

  @ApiBearerAuth()
  @Post('reviews/:id/reply')
  reply(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ReplyReviewDto) {
    return this.reviews.reply(user, id, dto.reply);
  }
}

@ApiTags('Admin — Avis')
@ApiBearerAuth()
@Controller('admin/reviews')
export class ReviewsAdminController {
  constructor(private readonly reviews: ReviewsService) {}

  @RequirePermissions(PERMISSIONS.REVIEWS_MODERATE)
  @Get()
  list(@Query() q: AdminReviewsDto) {
    return this.reviews.adminList(q);
  }

  @RequirePermissions(PERMISSIONS.REVIEWS_MODERATE)
  @Patch(':id/visibility')
  hide(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: HideReviewDto) {
    return this.reviews.setHidden(user, id, dto.hidden);
  }
}
