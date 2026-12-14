import { Body, Controller, Get, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, SkipPhoneCheck } from '../common/decorators';
import type { AuthUser } from '../common/types';
import { imageUpload } from '../storage/upload.options';
import { MessagingService } from './messaging.service';
import {
  ArchiveDto,
  ListConversationsDto,
  ListMessagesDto,
  OfferDto,
  RespondOfferDto,
  SendMessageDto,
  StartConversationDto,
} from './dto/messaging.dto';

@ApiTags('Messagerie')
@ApiBearerAuth()
@Controller()
export class MessagingController {
  constructor(private readonly messaging: MessagingService) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('conversations')
  start(@CurrentUser() user: AuthUser, @Body() dto: StartConversationDto) {
    return this.messaging.start(user, dto);
  }

  @Get('conversations')
  list(@CurrentUser() user: AuthUser, @Query() q: ListConversationsDto) {
    return this.messaging.list(user, q);
  }

  @Get('conversations/:id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.messaging.get(user, id);
  }

  @Get('conversations/:id/messages')
  messages(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query() q: ListMessagesDto) {
    return this.messaging.messages(user, id, q);
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Post('conversations/:id/messages')
  send(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SendMessageDto) {
    return this.messaging.send(user, id, dto.body);
  }

  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', imageUpload(1)))
  @Post('conversations/:id/images')
  image(@CurrentUser() user: AuthUser, @Param('id') id: string, @UploadedFile() file?: Express.Multer.File) {
    return this.messaging.sendImage(user, id, file);
  }

  @Post('conversations/:id/offers')
  offer(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: OfferDto) {
    return this.messaging.makeOffer(user, id, dto.amount, dto.note);
  }

  @Post('messages/:id/offer-response')
  respond(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: RespondOfferDto) {
    return this.messaging.respondOffer(user, id, dto.accept);
  }

  @Post('conversations/:id/read')
  @SkipPhoneCheck()
  read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.messaging.markRead(user, id);
  }

  @Patch('conversations/:id/archive')
  @SkipPhoneCheck()
  archive(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: ArchiveDto) {
    return this.messaging.archive(user, id, dto.archived);
  }
}
