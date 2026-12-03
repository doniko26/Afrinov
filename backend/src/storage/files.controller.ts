import { Controller, Get, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/decorators';
import { E } from '../common/errors';
import { StorageService } from './storage.service';

/** Ouverture des PDF publics (CV) : le fichier est relu côté serveur puis servi en lecture directe. */
@ApiTags('Fichiers')
@Controller('files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  @Public()
  @Get('doc')
  async doc(@Query('u') url: string | undefined, @Res() res: Response) {
    if (!url || url.length > 600) throw E.notFound();
    const buffer = await this.storage.readPublicDocument(url);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="cv.pdf"');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(buffer);
  }
}
