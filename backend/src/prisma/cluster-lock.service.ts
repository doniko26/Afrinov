import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/** Durée maximale d'une tâche verrouillée : au-delà, la transaction (et donc le verrou) est abandonnée. */
const MAX_JOB_MS = 15 * 60_000;

/**
 * Verrou entre instances (PostgreSQL « advisory lock ») pour les tâches planifiées.
 *
 * Quand l'API tourne sur plusieurs instances (Render qui passe à 2 instances, redéploiement qui chevauche l'ancienne version),
 * chaque instance déclenche les mêmes tâches : relances en double, commandes traitées deux fois, notifications multipliées.
 * Ici, la première instance prend le verrou et exécute ; les autres voient « déjà pris » et passent leur tour.
 *
 * Le verrou vit le temps d'une transaction : si l'instance plante en pleine tâche, la connexion tombe et le verrou est libéré tout seul
 * (pas de verrou « coincé » à nettoyer, pas de migration).
 */
@Injectable()
export class ClusterLockService {
  private readonly logger = new Logger(ClusterLockService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Exécute `job` seulement si aucune autre instance n'exécute déjà `name`.
   * Renvoie `{ ran: false }` quand le verrou est pris ailleurs. Si la base est injoignable, la tâche ne tourne pas (elle repassera).
   */
  async runExclusive<T>(name: string, job: () => Promise<T>): Promise<{ ran: true; value: T } | { ran: false }> {
    let failure: { error: unknown } | null = null;
    let outcome: { ran: true; value: T } | { ran: false };
    try {
      outcome = await this.prisma.$transaction(
        async (tx) => {
          const rows = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${`occaz-market:${name}`})) AS locked`;
          if (!rows[0]?.locked) return { ran: false as const };
          try {
            return { ran: true as const, value: await job() };
          } catch (error) {
            failure = { error }; // l'erreur de la tâche est renvoyée telle quelle à l'appelant (après libération du verrou)
            return { ran: false as const };
          }
        },
        { maxWait: 5_000, timeout: MAX_JOB_MS },
      );
    } catch (e) {
      this.logger.warn(`Tâche « ${name} » non exécutée : ${(e as Error).message}`);
      return { ran: false };
    }
    if (failure) throw (failure as { error: unknown }).error;
    return outcome;
  }
}
