import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import { E } from '../common/errors';
import { CloudinaryClient } from './cloudinary.client';

export interface StoredImage {
  url: string;
  thumbUrl: string;
  key: string;
  thumbKey: string;
  width: number;
  height: number;
}

const IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif', 'avif']);
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_DOC_BYTES = 8 * 1024 * 1024;

/**
 * Stockage des fichiers (local, S3 compatible ou Cloudinary).
 * - Images : ré-encodées en WebP, orientées, redimensionnées, métadonnées EXIF supprimées
 *   (dont la position GPS — protection de la vie privée des vendeurs).
 * - Documents privés (pièces d'identité) : jamais exposés publiquement.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: 'local' | 's3' | 'cloudinary';
  private readonly uploadDir: string;
  private readonly privateDir: string;
  private readonly publicApiUrl: string;
  private readonly s3?: S3Client;
  private readonly cloud?: CloudinaryClient;
  private readonly bucket: string;
  private readonly s3PublicUrl: string;

  constructor(config: ConfigService) {
    this.driver = config.get<'local' | 's3' | 'cloudinary'>('storage.driver') ?? 'local';
    this.uploadDir = path.resolve(config.get<string>('storage.uploadDir') ?? './uploads');
    this.privateDir = path.resolve(config.get<string>('storage.privateUploadDir') ?? './private-uploads');
    this.publicApiUrl = config.get<string>('publicApiUrl') ?? '';
    this.bucket = config.get<string>('storage.s3.bucket') ?? '';
    this.s3PublicUrl = config.get<string>('storage.s3.publicUrl') ?? '';
    if (this.driver === 'cloudinary') {
      this.cloud = new CloudinaryClient({
        cloudName: config.get<string>('storage.cloudinary.cloudName') ?? '',
        apiKey: config.get<string>('storage.cloudinary.apiKey') ?? '',
        apiSecret: config.get<string>('storage.cloudinary.apiSecret') ?? '',
      });
    }
    if (this.driver === 's3') {
      this.s3 = new S3Client({
        region: config.get<string>('storage.s3.region'),
        endpoint: config.get<string>('storage.s3.endpoint'),
        forcePathStyle: Boolean(config.get<string>('storage.s3.endpoint')),
        credentials: {
          accessKeyId: config.get<string>('storage.s3.accessKey') ?? '',
          secretAccessKey: config.get<string>('storage.s3.secretKey') ?? '',
        },
      });
    }
  }

  get localUploadDir(): string {
    return this.uploadDir;
  }

  /** Traite et enregistre une image (photo d'annonce, avatar, logo…). */
  async saveImage(buffer: Buffer, folder: string, maxSize = 1600): Promise<StoredImage> {
    if (!buffer?.length) throw E.badRequest('errors.upload.missing');
    if (buffer.length > MAX_IMAGE_BYTES) throw E.badRequest('errors.upload.tooLarge');
    let meta: sharp.Metadata;
    try {
      meta = await sharp(buffer, { limitInputPixels: 50_000_000 }).metadata();
    } catch {
      throw E.badRequest('errors.upload.invalidImage');
    }
    if (!meta.format || !IMAGE_FORMATS.has(meta.format)) throw E.badRequest('errors.upload.invalidImage');

    const id = randomUUID();
    const base = sharp(buffer, { limitInputPixels: 50_000_000 }).rotate();
    const main = await base
      .clone()
      .resize({ width: maxSize, height: maxSize, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
    const thumb = await base
      .clone()
      .resize({ width: 480, height: 480, fit: 'cover' })
      .webp({ quality: 72 })
      .toBuffer();

    const key = `${folder}/${id}.webp`;
    const thumbKey = `${folder}/${id}_thumb.webp`;
    await this.put(key, main.data, 'image/webp');
    await this.put(thumbKey, thumb, 'image/webp');
    return {
      key,
      thumbKey,
      url: this.publicUrl(key),
      thumbUrl: this.publicUrl(thumbKey),
      width: main.info.width,
      height: main.info.height,
    };
  }

  /** Enregistre un PDF public (CV). Vérifie la signature du fichier. */
  async savePdf(buffer: Buffer, folder: string): Promise<{ key: string; url: string }> {
    if (!buffer?.length) throw E.badRequest('errors.upload.missing');
    if (buffer.length > MAX_DOC_BYTES) throw E.badRequest('errors.upload.tooLarge');
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') throw E.badRequest('errors.upload.invalidFile');
    const key = `${folder}/${randomUUID()}.pdf`;
    await this.put(key, buffer, 'application/pdf');
    return { key, url: this.publicUrl(key) };
  }

  /** Enregistre un document privé (pièce d'identité) — image ré-encodée, sans EXIF. */
  async savePrivateImage(buffer: Buffer, folder: string): Promise<string> {
    const img = await this.saveImageBuffer(buffer);
    const key = `private/${folder}/${randomUUID()}.webp`;
    if (this.driver === 'cloudinary') {
      await this.cloud!.upload(key, img, 'image/webp', true);
    } else if (this.driver === 's3') {
      await this.s3!.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: img, ContentType: 'image/webp' }));
    } else {
      const full = path.join(this.privateDir, key);
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, img);
    }
    return key;
  }

  async readPrivate(key: string): Promise<Buffer> {
    if (!key.startsWith('private/') || key.includes('..')) throw E.notFound();
    if (this.driver === 'cloudinary') return this.cloud!.downloadPrivate(key);
    if (this.driver === 's3') {
      const res = await this.s3!.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      const bytes = await res.Body!.transformToByteArray();
      return Buffer.from(bytes);
    }
    return fs.readFile(path.join(this.privateDir, key));
  }

  async delete(key?: string | null): Promise<void> {
    if (!key || key.includes('..')) return;
    try {
      if (this.driver === 'cloudinary') {
        await this.cloud!.destroy(key, key.startsWith('private/'));
      } else if (this.driver === 's3') {
        await this.s3!.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      } else {
        const dir = key.startsWith('private/') ? this.privateDir : this.uploadDir;
        await fs.unlink(path.join(dir, key));
      }
    } catch (e) {
      this.logger.warn(`Suppression impossible (${key}) : ${(e as Error).message}`);
    }
  }

  /** Clé de stockage à partir d'une URL publique (pour supprimer un ancien avatar…). */
  keyFromUrl(url?: string | null): string | null {
    if (!url) return null;
    const prefixes = [`${this.publicApiUrl}/uploads/`, `${this.s3PublicUrl}/`, ...(this.cloud?.urlPrefixes() ?? [])];
    for (const p of prefixes) if (p.length > 1 && url.startsWith(p)) return url.slice(p.length);
    return null;
  }

  private async saveImageBuffer(buffer: Buffer): Promise<Buffer> {
    if (!buffer?.length) throw E.badRequest('errors.upload.missing');
    if (buffer.length > MAX_IMAGE_BYTES) throw E.badRequest('errors.upload.tooLarge');
    try {
      return await sharp(buffer, { limitInputPixels: 50_000_000 })
        .rotate()
        .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw E.badRequest('errors.upload.invalidImage');
    }
  }

  private async put(key: string, body: Buffer, contentType: string): Promise<void> {
    if (this.driver === 'cloudinary') {
      await this.cloud!.upload(key, body, contentType);
      return;
    }
    if (this.driver === 's3') {
      await this.s3!.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
      return;
    }
    const full = path.join(this.uploadDir, key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, body);
  }

  private publicUrl(key: string): string {
    if (this.driver === 'cloudinary') return this.cloud!.publicUrl(key);
    return this.driver === 's3' ? `${this.s3PublicUrl}/${key}` : `${this.publicApiUrl}/uploads/${key}`;
  }
}
