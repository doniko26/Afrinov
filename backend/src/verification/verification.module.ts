import { Global, Module } from '@nestjs/common';
import { VerificationAdminController, VerificationController } from './verification.controller';
import { VerificationService } from './verification.service';

@Global()
@Module({ controllers: [VerificationController, VerificationAdminController], providers: [VerificationService], exports: [VerificationService] })
export class VerificationModule {}
