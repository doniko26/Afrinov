import { SYSTEM_ROLES } from '../common/constants/permissions';
import type { AuthUser } from '../common/types';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AccessControlService } from '../auth/access-control.service';
import { E } from '../common/errors';
import { UpsertRoleDto } from './dto/admin.dto';

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessControlService,
  ) {}

  permissions() {
    return this.prisma.permission.findMany({ orderBy: [{ group: 'asc' }, { key: 'asc' }] });
  }

  async list() {
    const roles = await this.prisma.role.findMany({
      include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } },
      orderBy: { key: 'asc' },
    });
    return roles.map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      usersCount: r._count.users,
      permissions: r.permissions.map((p) => p.permission.key),
    }));
  }

  async upsert(dto: UpsertRoleDto, actor: AuthUser) {
    // hors super-administrateur : impossible d'ajouter à un rôle un droit qu'on ne possède pas
    if (!actor.roles.includes(SYSTEM_ROLES.SUPER_ADMIN) && (dto.key === SYSTEM_ROLES.SUPER_ADMIN || dto.permissions.some((p) => !actor.permissions.includes(p)))) {
      throw E.forbidden('errors.user.protected');
    }
    const perms = await this.prisma.permission.findMany({ where: { key: { in: dto.permissions } } });
    if (perms.length !== new Set(dto.permissions).size) throw E.badRequest('errors.common.validation', undefined, ['permissions']);
    const role = await this.prisma.role.upsert({
      where: { key: dto.key },
      update: { name: dto.name, description: dto.description },
      create: { key: dto.key, name: dto.name, description: dto.description },
    });
    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId: role.id } }),
      this.prisma.rolePermission.createMany({ data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })) }),
    ]);
    this.access.invalidateAll();
    return (await this.list()).find((r) => r.id === role.id);
  }

  async remove(id: string) {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw E.notFound('errors.role.notFound');
    if (role.isSystem) throw E.badRequest('errors.role.system');
    await this.prisma.role.delete({ where: { id } });
    this.access.invalidateAll();
    return { success: true };
  }
}
