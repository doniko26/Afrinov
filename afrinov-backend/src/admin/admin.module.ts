import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AdminController, AdminRolesController, AdminUsersController } from './admin.controller';
import { AdminUsersService } from './admin-users.service';
import { DashboardService } from './dashboard.service';
import { RolesService } from './roles.service';

@Module({
  imports: [UsersModule],
  controllers: [AdminController, AdminUsersController, AdminRolesController],
  providers: [AdminUsersService, RolesService, DashboardService],
})
export class AdminModule {}
