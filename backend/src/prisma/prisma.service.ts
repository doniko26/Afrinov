import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      log: process.env.NODE_ENV === 'production' ? ['error'] : ['error', 'warn'],
    });
  }

  /**
   * Connexion au démarrage, avec quelques nouvelles tentatives : une base gratuite (Neon…) peut mettre plusieurs secondes
   * à se réveiller. Sans cela, le serveur plantait au démarrage et l'hébergeur répondait 502 en boucle.
   * Si la base reste injoignable, le serveur démarre quand même : Prisma se reconnecte à la première requête.
   */
  async onModuleInit(): Promise<void> {
    const attempts = 6;
    for (let i = 1; i <= attempts; i++) {
      try {
        await this.$connect();
        this.logger.log('Connexion PostgreSQL établie');
        return;
      } catch (e) {
        this.logger.warn(`Connexion PostgreSQL ${i}/${attempts} : ${(e as Error).message.split('\n').pop()?.trim() ?? 'échec'}`);
        if (i < attempts) await new Promise((resolve) => setTimeout(resolve, 3_000 * i));
      }
    }
    this.logger.error('Base de données injoignable au démarrage : le serveur démarre quand même et réessaiera à la première requête.');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
