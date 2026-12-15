import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/decorators';

/**
 * Pont « ouvrir dans l'application » pour les e-mails : les clients mail refusent les liens `ardo://`,
 * on envoie donc un lien https qui relance l'application (écran demandé) depuis le navigateur.
 */
@ApiTags('Liens')
@Controller('open')
export class OpenController {
  @Public()
  @Get()
  open(@Query('to') to: string | undefined, @Res() res: Response) {
    const path = /^[a-zA-Z0-9/_-]{1,120}$/.test(to ?? '') ? to!.replace(/^\/+/, '') : 'notifications';
    const target = `ardo://${path}`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Occa’Z Market</title><meta http-equiv="refresh" content="0;url=${target}"></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#EEF2F8;font-family:Segoe UI,Roboto,Arial,sans-serif;text-align:center">
<div style="max-width:340px;padding:32px;background:#fff;border-radius:20px;box-shadow:0 8px 30px rgba(23,48,107,.12)">
<div style="font-size:26px;font-weight:800;letter-spacing:2px;color:#17306B">Occa’Z Market</div>
<p style="color:#374151;line-height:1.6">Ouverture de l'application…</p>
<a href="${target}" style="display:inline-block;padding:13px 24px;background:#17306B;color:#fff;border-radius:12px;text-decoration:none;font-weight:700">Ouvrir Occa’Z Market</a>
<p style="color:#9CA3AF;font-size:12px;line-height:1.5">Rien ne se passe ? Vérifiez que l'application Occa’Z Market est installée, puis rouvrez cet e-mail.</p></div>
<script>setTimeout(function(){location.href=${JSON.stringify(target)}},50)</script></body></html>`);
  }
}
