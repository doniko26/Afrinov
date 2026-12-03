import { Global, Module } from '@nestjs/common';
import { NudgesService } from './nudges.service';

@Global()
@Module({ providers: [NudgesService], exports: [NudgesService] })
export class NudgesModule {}
