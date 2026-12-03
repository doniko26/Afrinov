import { Body, Controller, Get, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AllowUnverified, CurrentUser, RequirePermissions } from '../common/decorators';
import { PERMISSIONS } from '../common/constants/permissions';
import { PaginationDto } from '../common/dto/pagination.dto';
import type { AuthUser } from '../common/types';
import { documentUpload } from '../storage/upload.options';
import { BusinessDecisionDto, BusinessDocumentDto } from './verification.dto';
import { VerificationService } from './verification.service';

@ApiTags('Vérification')
@ApiBearerAuth()
@Controller('me/verification')
export class VerificationController {
  constructor(private readonly verification: VerificationService) {}

  /** Où en est la vérification (identité + entreprise) et code du jour pour le selfie. */
  @AllowUnverified()
  @Get()
  status(@CurrentUser() user: AuthUser) {
    return this.verification.myStatus(user);
  }

  @AllowUnverified()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', documentUpload))
  @Post('business-documents')
  business(@CurrentUser() user: AuthUser, @Body() dto: BusinessDocumentDto, @UploadedFile() file?: Express.Multer.File) {
    return this.verification.submitBusinessDocument(user, dto, file);
  }
}

@ApiTags('Admin — Vérification entreprise')
@ApiBearerAuth()
@Controller('admin/verification/business')
export class VerificationAdminController {
  constructor(private readonly verification: VerificationService) {}

  @RequirePermissions(PERMISSIONS.USERS_VERIFY_IDENTITY)
  @Get('queue')
  queue(@Query() q: PaginationDto) {
    return this.verification.businessQueue(q.page, q.limit);
  }

  @RequirePermissions(PERMISSIONS.USERS_VERIFY_IDENTITY)
  @Get(':id/file')
  async file(@Param('id') id: string, @Res() res: Response) {
    const buffer = await this.verification.businessFile(id);
    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  }

  @RequirePermissions(PERMISSIONS.USERS_VERIFY_IDENTITY)
  @Post(':id/decision')
  decision(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: BusinessDecisionDto) {
    return this.verification.businessDecision(user, id, dto.status, dto.reason);
  }
}
