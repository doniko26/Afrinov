import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('Santé')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Réveil / maintien en éveil : répond tout de suite, SANS toucher à la base de données.
   * (À utiliser pour les pings périodiques et le « health check » de l'hébergeur : cela évite de garder
   * la base Neon éveillée en permanence et d'épuiser son quota d'heures gratuit.)
   */
  @Public()
  @Get('ping')
  ping() {
    return { ok: true, time: new Date().toISOString() };
  }

  @Public()
  @Get()
  async health() {
    const started = Date.now();
    let database = 'up';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      database = 'down';
    }
    return { status: database === 'up' ? 'ok' : 'degraded', database, latencyMs: Date.now() - started, uptime: Math.round(process.uptime()), time: new Date().toISOString() };
  }
}
