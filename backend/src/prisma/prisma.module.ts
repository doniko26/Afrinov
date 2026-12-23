import { Global, Module } from '@nestjs/common';
import { ClusterLockService } from './cluster-lock.service';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService, ClusterLockService],
  exports: [PrismaService, ClusterLockService],
})
export class PrismaModule {}
