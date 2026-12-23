import { Injectable, Logger, OnApplicationBootstrap, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ClusterLockService } from '../prisma/cluster-lock.service';
import { StorageService } from './storage.service';

const LEGACY = /^(cv|applications)\/.+\.pdf$/i;

/**
 * Passage des anciens PDF (CV, candidatures), lisibles par lien public, vers le stockage privé.
 * À activer une seule fois avec PRIVATE_PDF_MIGRATION=1, puis retirer la variable. Reprenable : chaque fichier est
 * copié (même nom sous « private/ »), relu, rattaché en base, et seulement ensuite supprimé de l'espace public.
 */
@Injectable()
export class PrivateDocsMigrationService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PrivateDocsMigrationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @Optional() private readonly lock?: ClusterLockService,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.PRIVATE_PDF_MIGRATION !== '1') return;
    const run = () => this.migrate();
    void (this.lock ? this.lock.runExclusive('storage.privatePdfMigration', run) : run()).catch((e) => this.logger.error(`Migration des PDF interrompue : ${(e as Error).message}`));
  }

  async migrate(): Promise<{ moved: number; failed: number }> {
    const [profiles, applications] = await Promise.all([
      this.prisma.professionalProfile.findMany({ where: { cvUrl: { not: null } }, select: { cvUrl: true } }),
      this.prisma.jobApplication.findMany({ where: { cvUrl: { not: null } }, select: { cvUrl: true } }),
    ]);
    const urls = new Set<string>();
    for (const r of [...profiles, ...applications]) if (r.cvUrl && !r.cvUrl.startsWith('private/')) urls.add(r.cvUrl);
    let moved = 0;
    let failed = 0;
    for (const url of urls) {
      const key = this.storage.keyFromUrl(url);
      if (!key || !LEGACY.test(key)) continue;
      try {
        const privateKey = await this.storage.makeDocumentPrivate(key);
        await this.prisma.professionalProfile.updateMany({ where: { cvUrl: url }, data: { cvUrl: privateKey } });
        await this.prisma.jobApplication.updateMany({ where: { cvUrl: url }, data: { cvUrl: privateKey } });
        await this.storage.delete(key); // l'original public n'est supprimé qu'une fois la copie privée en place
        moved++;
      } catch (e) {
        failed++;
        this.logger.warn(`PDF non migré (${key}) : ${(e as Error).message}`);
      }
    }
    this.logger.log(`Migration des PDF privés terminée : ${moved} déplacé(s), ${failed} en échec, ${urls.size} examiné(s).`);
    return { moved, failed };
  }
}
