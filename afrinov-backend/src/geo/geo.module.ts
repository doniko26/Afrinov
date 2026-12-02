import { Global, Module } from '@nestjs/common';
import { GeoAdminController, GeoController } from './geo.controller';
import { GeoService } from './geo.service';

@Global()
@Module({ controllers: [GeoController, GeoAdminController], providers: [GeoService], exports: [GeoService] })
export class GeoModule {}
