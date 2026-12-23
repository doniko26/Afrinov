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

  /**
   * `k` + `e` + `s` : PDF privé (CV, candidature) ouvert par un lien signé et temporaire.
   * `u` : ancien lien public, conservé le temps que les anciens fichiers soient passés en privé.
   */
  @Public()
  @Get('doc')
  async doc(@Query('u') url: string | undefined, @Query('k') key: string | undefined, @Query('e') expires: string | undefined, @Query('s') sig: string | undefined, @Res() res: Response) {
    let buffer: Buffer;
    if (key) {
      if (key.length > 300 || !expires || !sig) throw E.notFound();
      buffer = await this.storage.readSignedDocument(key, Number(expires), sig);
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      if (!url || url.length > 600) throw E.notFound();
      buffer = await this.storage.readPublicDocument(url);
      res.setHeader('Cache-Control', 'public, max-age=300');
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="cv.pdf"');
    res.setHeader('X-Robots-Tag', 'noindex, noarchive');
    res.send(buffer);
  }
}
