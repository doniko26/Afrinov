import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AdminOpsController } from './admin-ops.controller';
import { ExportsService } from './exports.service';
import { SystemService } from './system.service';
import { AdminController, AdminRolesController, AdminUsersController } from './admin.controller';
import { AdminUsersService } from './admin-users.service';
import { DashboardService } from './dashboard.service';
import { RolesService } from './roles.service';

@Module({
  imports: [UsersModule],
  controllers: [AdminController, AdminUsersController, AdminRolesController, AdminOpsController],
  providers: [AdminUsersService, RolesService, DashboardService, SystemService, ExportsService],
})
export class AdminModule {}
