import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { memoryStorage } from 'multer';

/** Fichiers gardés en mémoire puis traités par StorageService (jamais écrits bruts sur disque). */
export const imageUpload = (maxFiles = 12): MulterOptions => ({
  storage: memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: maxFiles },
});

export const documentUpload: MulterOptions = {
  storage: memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 3 },
};
