import type { Request } from 'express';
import { clientIp } from '../utils/request-context';
import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/** Limitation de débit HTTP uniquement (les événements WebSocket ne passent pas par ce garde). */
@Injectable()
export class HttpThrottlerGuard extends ThrottlerGuard {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    return super.canActivate(context);
  }

  /** La limite s'applique à la vraie adresse du client, pas à celle d'un relais partagé. */
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    return clientIp(req as unknown as Request) ?? 'inconnu';
  }
}
