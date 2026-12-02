import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators';
import { SettingsService } from './settings.service';

@ApiTags('Paramètres publics')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** Paramètres exposés aux applications (limites, moyens de paiement, étiquettes de pièces…). */
  @Public()
  @Get('public')
  publicSettings() {
    return this.settings.publicSettings();
  }
}
