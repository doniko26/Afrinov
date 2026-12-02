import { Global, Module } from '@nestjs/common';
import { ModerationAdminController } from './moderation.controller';
import { ModerationService } from './moderation.service';

@Global()
@Module({ controllers: [ModerationAdminController], providers: [ModerationService], exports: [ModerationService] })
export class ModerationModule {}
