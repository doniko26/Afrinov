import { Body, Controller, Get, Param, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public } from '../common/decorators';
import type { AuthUser } from '../common/types';
import { documentUpload } from '../storage/upload.options';
import { JobsService } from './jobs.service';
import { ApplicationStatusDto, ApplyDto, ListApplicationsDto, TalentSearchDto, UpsertProfessionalProfileDto } from './dto/jobs.dto';

@ApiTags('Emploi & talents')
@Controller()
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @ApiBearerAuth()
  @Get('me/professional-profile')
  myProfile(@CurrentUser() user: AuthUser) {
    return this.jobs.myProfile(user.id);
  }

  @ApiBearerAuth()
  @Put('me/professional-profile')
  upsert(@CurrentUser() user: AuthUser, @Body() dto: UpsertProfessionalProfileDto) {
    return this.jobs.upsertProfile(user.id, dto);
  }

  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', documentUpload))
  @Post('me/professional-profile/cv')
  cv(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    return this.jobs.uploadCv(user.id, file);
  }

  @ApiBearerAuth()
  @Get('me/applications')
  myApplications(@CurrentUser() user: AuthUser, @Query() q: ListApplicationsDto) {
    return this.jobs.myApplications(user.id, q);
  }

  @ApiBearerAuth()
  @Post('me/applications/:id/withdraw')
  withdraw(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobs.withdraw(user.id, id);
  }

  @Public()
  @Get('talents')
  talents(@Query() q: TalentSearchDto, @CurrentUser() user?: AuthUser) {
    return this.jobs.talents(q, user?.id);
  }

  @Public()
  @Get('talents/:id')
  talent(@Param('id') id: string, @CurrentUser() user?: AuthUser) {
    return this.jobs.talent(id, user?.id);
  }

  /** Postuler (CV PDF facultatif ; sinon le CV du profil pro est utilisé). */
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('cv', documentUpload))
  @Post('listings/:id/apply')
  apply(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ApplyDto, @UploadedFile() file?: Express.Multer.File) {
    return this.jobs.apply(user, id, dto.coverLetter, file);
  }

  @ApiBearerAuth()
  @Get('listings/:id/applications')
  applications(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query() q: ListApplicationsDto) {
    return this.jobs.applicationsForListing(user, id, q);
  }

  @ApiBearerAuth()
  @Patch('applications/:id/status')
  status(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ApplicationStatusDto) {
    return this.jobs.setStatus(user, id, dto.status);
  }
}
