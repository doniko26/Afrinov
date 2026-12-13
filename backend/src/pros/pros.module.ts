import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging/messaging.module';
import { ProRequestsService } from './pro-requests.service';
import { ProsAdminController, ProsController, TradesAdminController } from './pros.controller';
import { ProsService } from './pros.service';
import { TradesService } from './trades.service';

@Module({
  imports: [MessagingModule],
  controllers: [ProsController, ProsAdminController, TradesAdminController],
  providers: [ProsService, ProRequestsService, TradesService],
  exports: [ProsService, ProRequestsService, TradesService],
})
export class ProsModule {}
