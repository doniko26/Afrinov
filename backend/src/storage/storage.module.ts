import { Global, Module } from '@nestjs/common';
import { FilesController } from './files.controller';
import { PrivateDocsMigrationService } from './private-docs-migration.service';
import { StorageService } from './storage.service';

@Global()
@Module({ controllers: [FilesController], providers: [StorageService, PrivateDocsMigrationService], exports: [StorageService] })
export class StorageModule {}
