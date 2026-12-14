import { Body, Controller, ForbiddenException, Get, Header, HttpCode, Post, Query, RawBodyRequest, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../common/decorators';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { PhoneService, type WebhookBody } from './phone.service';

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
    if (!this.whatsapp.checkSignature(req.rawBody, req.header('x-hub-signature-256'))) throw new ForbiddenException();
    this.whatsapp.lastWebhookAt = new Date();
    await this.phone.receive(body as WebhookBody);
    return { received: true };
  }
}
