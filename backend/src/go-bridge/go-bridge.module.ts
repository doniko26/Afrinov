import { Module } from '@nestjs/common';
import { GoBridgeController } from './go-bridge.controller';
import { GoBridgeService } from './go-bridge.service';

@Module({ controllers: [GoBridgeController], providers: [GoBridgeService], exports: [GoBridgeService] })
export class GoBridgeModule {}
