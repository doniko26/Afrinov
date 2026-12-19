import { Body, Controller, ForbiddenException, Get, Header, HttpCode, Logger, Post, Query, RawBodyRequest, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../common/decorators';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { PhoneService, type WebhookBody } from './phone.service';

const GO_CODE = /\bGO[-\s]?\d{6}\b/i;

/** Un message texte contient un code d'Occa'Z GO (et la transmission est configurée). */
function hasGoCode(body: WebhookBody): boolean {
  if (!process.env.WHATSAPP_FORWARD_URL) return false;
  return (body.entry ?? []).some((e) =>
    (e.changes ?? []).some((c) => (c.value?.messages ?? []).some((m) => m.type === 'text' && GO_CODE.test(m.text?.body ?? ''))),
  );
}

/** Sans attendre : GO peut mettre du temps à se réveiller, et Meta veut une réponse rapide. Un échec est seulement journalisé. */
function forwardToGo(rawBody: Buffer, signature: string | undefined): void {
  const logger = new Logger('WhatsAppForward');
  void fetch(process.env.WHATSAPP_FORWARD_URL!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(signature ? { 'x-hub-signature-256': signature } : {}) },
    body: new Uint8Array(rawBody),
    signal: AbortSignal.timeout(90_000),
  })
    .then((res) => {
      if (!res.ok) logger.warn(`Transmission à GO refusée (${res.status})`);
    })
    .catch((e: Error) => logger.warn(`Transmission à GO impossible : ${e.message}`));
}

/** Adresse à déclarer chez Meta : …/api/v1/whatsapp/webhook */
@ApiExcludeController()
@Public()
@SkipThrottle()
@Controller('whatsapp/webhook')
export class WhatsappWebhookController {
  constructor(
    private readonly whatsapp: WhatsappService,
    private readonly phone: PhoneService,
  ) {}

  /** Contrôle de l'adresse par Meta lors de la configuration. */
  @Get()
  @Header('Content-Type', 'text/plain')
  verify(@Query('hub.mode') mode: string, @Query('hub.verify_token') token: string, @Query('hub.challenge') challenge: string): string {
    if (mode !== 'subscribe' || !this.whatsapp.checkVerifyToken(String(token ?? ''))) throw new ForbiddenException();
    return String(challenge ?? '').replace(/[^\w-]/g, '');
  }

  @Post()
  @HttpCode(200)
  async receive(@Req() req: RawBodyRequest<Request>, @Body() body: Record<string, unknown>) {
    const signature = req.header('x-hub-signature-256');
    if (!this.whatsapp.checkSignature(req.rawBody, signature)) throw new ForbiddenException();
    this.whatsapp.lastWebhookAt = new Date();
    // Numéro partagé avec Occa'Z GO : ses codes commencent par « GO- » ; le message est transmis tel quel (même signature) à GO.
    if (req.rawBody && hasGoCode(body as WebhookBody)) {
      forwardToGo(req.rawBody, signature);
      return { received: true, forwarded: true };
    }
    await this.phone.receive(body as WebhookBody);
    return { received: true };
  }
}
