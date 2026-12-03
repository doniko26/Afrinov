import { Global, Module } from '@nestjs/common';
import { OpenController } from './open.controller';
import { MailService } from './mail.service';

@Global()
@Module({ controllers: [OpenController], providers: [MailService], exports: [MailService] })
export class MailModule {}
