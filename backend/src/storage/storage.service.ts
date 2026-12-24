import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createHash, randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import sharp, { type Metadata } from 'sharp';
import { AppException, E } from '../common/errors';
import { isPrivateDocKey, signPrivateDoc, thumbKeyOf, verifyPrivateDoc } from './private-doc';

export interface StoredImage {
  url: string;
  thumbUrl: string;
  key: string;
  thumbKey: string;
  width: number;
  height: number;
}

export type StorageDriver = 'local' | 's3' | 'cloudinary';

interface CloudinaryCredentials {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

type CloudinaryResource = 'image' | 'raw';
type CloudinaryDelivery = 'upload' | 'private';

// Hébergeur gratuit (≈ 512 Mo de RAM) : pas de cache libvips et un seul thread, sinon un lot de photos de téléphone peut saturer la mémoire
sharp.cache(false);
sharp.concurrency(1);

const IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif', 'avif']);
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_DOC_BYTES = 8 * 1024 * 1024;
const CLOUDINARY_API = 'https://api.cloudinary.com/v1_1';
const CLOUDINARY_CDN = 'https://res.cloudinary.com';
const CLOUDINARY_TIMEOUT_MS = 30_000;

/**
 * Stockage des fichiers : local (développement), Cloudinary ou S3 compatible.
 * - Images : ré-encodées en WebP, orientées, redimensionnées, métadonnées EXIF supprimées
 *   (dont la position GPS — protection de la vie privée des vendeurs).
 * - Documents privés (pièces d'identité) : jamais exposés publiquement
 *   (Cloudinary : type « private », lisible uniquement via une URL signée côté API).
 *
 * Les clés restent identiques quel que soit le fournisseur (ex. `listings/<id>/<uuid>.webp`) :
 * l'URL publique et la suppression s'en déduisent, sans colonne supplémentaire en base.
 * Cloudinary est appelé par son API REST signée (aucune dépendance npm à ajouter).
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: StorageDriver;
  private readonly uploadDir: string;
  private readonly privateDir: string;
  private readonly publicApiUrl: string;
  private readonly apiPrefix: string;
  private readonly docSecret: string;
  private readonly s3?: S3Client;
  private readonly bucket: string;
  private readonly s3PublicUrl: string;
  private readonly cloudinary?: CloudinaryCredentials;

  constructor(config: ConfigService) {
    this.driver = config.get<StorageDriver>('storage.driver') ?? 'local';
    this.uploadDir = path.resolve(config.get<string>('storage.uploadDir') ?? './uploads');
    this.privateDir = path.resolve(config.get<string>('storage.privateUploadDir') ?? './private-uploads');
    this.publicApiUrl = config.get<string>('publicApiUrl') ?? '';
    this.apiPrefix = (config.get<string>('apiPrefix') ?? 'api/v1').replace(/^\/+|\/+$/g, '');
    this.docSecret = config.get<string>('jwt.accessSecret') ?? '';
    this.bucket = config.get<string>('storage.s3.bucket') ?? '';
    this.s3PublicUrl = config.get<string>('storage.s3.publicUrl') ?? '';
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
    if (this.driver === 'cloudinary') {
      const c = config.get<CloudinaryCredentials>('storage.cloudinary');
      if (!c?.cloudName || !c.apiKey || !c.apiSecret) {
        throw new Error('STORAGE_DRIVER=cloudinary : renseignez CLOUDINARY_URL (ou CLOUDINARY_CLOUD_NAME / _API_KEY / _API_SECRET)');
      }
      this.cloudinary = c;
    }
    if (this.driver === 'local' && config.get<string>('env') === 'production') {
      this.logger.warn(
        'STORAGE_DRIVER=local en production : les photos seront effacées à chaque redéploiement. Utilisez cloudinary ou s3.',
      );
    }
    this.logger.log(`Stockage des fichiers : ${this.driver}`);
  }

  get storageDriver(): StorageDriver {
    return this.driver;
  }

  get localUploadDir(): string {
    return this.uploadDir;
  }

  /** Traite et enregistre une image (photo d'annonce, avatar, logo…). */
  async saveImage(buffer: Buffer, folder: string, maxSize = 1600): Promise<StoredImage> {
    if (!buffer?.length) throw E.badRequest('errors.upload.missing');
    if (buffer.length > MAX_IMAGE_BYTES) throw E.badRequest('errors.upload.tooLarge');
    let meta: Metadata;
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
    try {
      await this.put(thumbKey, thumb, 'image/webp');
    } catch (e) {
      await this.delete(key); // pas d'image orpheline si la miniature échoue
      throw e;
    }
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

  /** Écrit un fichier sous « private/… » : jamais d'URL publique, lisible seulement via l'API. */
  private async putPrivate(key: string, body: Buffer, contentType: string): Promise<void> {
    if (this.driver === 's3') {
      await this.s3!.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
    } else if (this.driver === 'cloudinary') {
      await this.cloudinaryUpload(key, body, contentType);
    } else {
      const full = path.join(this.privateDir, key);
      await fs.mkdir(path.dirname(full), { recursive: true });
      await fs.writeFile(full, body);
    }
  }

  /** Enregistre un document privé (pièce d'identité) — image ré-encodée, sans EXIF. */
  async savePrivateImage(buffer: Buffer, folder: string): Promise<string> {
    const img = await this.saveImageBuffer(buffer);
    const key = `private/${folder}/${randomUUID()}.webp`;
    await this.putPrivate(key, img, 'image/webp');
    return key;
  }

  /** Photo privée affichée en grille (état des lieux) : l'image et sa miniature de 360 px. */
  async savePrivatePhoto(buffer: Buffer, folder: string): Promise<string> {
    const img = await this.saveImageBuffer(buffer);
    const thumb = await sharp(img).resize({ width: 360, height: 360, fit: 'cover' }).webp({ quality: 70 }).toBuffer();
    const key = `private/${folder}/${randomUUID()}.webp`;
    await this.putPrivate(key, img, 'image/webp');
    try {
      await this.putPrivate(thumbKeyOf(key), thumb, 'image/webp');
    } catch (e) {
      await this.delete(key); // pas d'image orpheline si la miniature échoue
      throw e;
    }
    return key;
  }

  /** Enregistre un PDF privé (CV, candidature) et renvoie sa clé `private/…` — c'est elle qui est stockée en base. */
  async savePrivatePdf(buffer: Buffer, folder: string): Promise<string> {
    if (!buffer?.length) throw E.badRequest('errors.upload.missing');
    if (buffer.length > MAX_DOC_BYTES) throw E.badRequest('errors.upload.tooLarge');
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') throw E.badRequest('errors.upload.invalidFile');
    const key = `private/${folder}/${randomUUID()}.pdf`;
    await this.putPrivate(key, buffer, 'application/pdf');
    return key;
  }

  /** Copie un ancien PDF public vers le stockage privé (même nom sous « private/ »), après relecture de la copie. */
  async makeDocumentPrivate(publicKey: string): Promise<string> {
    if (!this.isPublicDocumentKey(publicKey)) throw E.notFound();
    const privateKey = `private/${publicKey}`;
    const body = await this.readPublicDocument(this.publicUrl(publicKey));
    if (body.subarray(0, 5).toString('ascii') !== '%PDF-') throw E.badRequest('errors.upload.invalidFile');
    await this.putPrivate(privateKey, body, 'application/pdf');
    const check = await this.readPrivate(privateKey); // on ne supprime l'original que si la copie est bien lisible
    if (check.length !== body.length) throw this.storageFailed();
    return privateKey;
  }

  async readPrivate(key: string): Promise<Buffer> {
    if (!key.startsWith('private/') || key.includes('..')) throw E.notFound();
    if (this.driver === 's3') {
      const res = await this.s3!.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      const bytes = await res.Body!.transformToByteArray();
      return Buffer.from(bytes);
    }
    if (this.driver === 'cloudinary') return this.cloudinaryReadPrivate(key);
    return fs.readFile(path.join(this.privateDir, key));
  }

  /**
   * URL à donner aux clients pour ouvrir un PDF (CV). Cloudinary refuse par défaut la livraison directe des
   * PDF (401 « deny or ACL failure ») : on passe donc par l'API (`/files/doc`), qui lit le fichier avec une
   * requête signée. Les autres hébergeurs gardent leur URL publique.
   */
  documentUrl(url?: string | null): string | null {
    if (!url) return null;
    if (isPrivateDocKey(url)) {
      // PDF privé : lien signé qui expire (l'API ne le fournit qu'aux personnes autorisées à voir ce document)
      const { expires, sig } = signPrivateDoc(url, this.docSecret);
      return `${this.publicApiUrl}/${this.apiPrefix}/files/doc?k=${encodeURIComponent(url)}&e=${expires}&s=${sig}`;
    }
    if (this.driver !== 'cloudinary') return url;
    const key = this.keyFromUrl(url);
    if (!key || !this.isPublicDocumentKey(key)) return url;
    return `${this.publicApiUrl}/${this.apiPrefix}/files/doc?u=${encodeURIComponent(url)}`;
  }

  /** Lien signé et temporaire vers une photo privée (état des lieux). */
  signedImageUrl(key: string): string {
    const { expires, sig } = signPrivateDoc(key, this.docSecret);
    return `${this.publicApiUrl}/${this.apiPrefix}/files/doc?k=${encodeURIComponent(key)}&e=${expires}&s=${sig}`;
  }

  /** Lit un fichier privé si le lien signé est valide et non expiré. */
  async readSignedDocument(key: string, expires: number, sig: string): Promise<Buffer> {
    if (!verifyPrivateDoc(key, expires, sig, this.docSecret)) throw E.notFound();
    try {
      return await this.readPrivate(key);
    } catch (e) {
      // photo enregistrée avant les miniatures : on sert l'image entière
      if (!key.endsWith('_thumb.webp')) throw e;
      return this.readPrivate(key.replace(/_thumb\.webp$/, '.webp'));
    }
  }

  private isPublicDocumentKey(key: string): boolean {
    return /^(cv|applications)\//.test(key) && key.toLowerCase().endsWith('.pdf') && !key.includes('..');
  }

  /** Lit un PDF public (CV) à partir de son URL d'origine. */
  async readPublicDocument(url: string): Promise<Buffer> {
    const key = this.keyFromUrl(url);
    if (!key || !this.isPublicDocumentKey(key)) throw E.notFound();
    if (this.driver === 's3') {
      const res = await this.s3!.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return Buffer.from(await res.Body!.transformToByteArray());
    }
    if (this.driver === 'cloudinary') return this.cloudinaryReadPrivate(key);
    return fs.readFile(path.join(this.uploadDir, key));
  }

  /** Supprime un fichier. Ne lève jamais d'erreur (journalise seulement). */
  async delete(key?: string | null): Promise<void> {
    if (!key || key.includes('..')) return;
    try {
      if (this.driver === 's3') {
        await this.s3!.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      } else if (this.driver === 'cloudinary') {
        await this.cloudinaryDestroy(key);
      } else {
        const dir = key.startsWith('private/') ? this.privateDir : this.uploadDir;
        await fs.unlink(path.join(dir, key));
      }
    } catch (e) {
      this.logger.warn(`Suppression impossible (${key}) : ${(e as Error).message}`);
    }
  }

  /** Supprime une image publique et sa miniature à partir de sa clé principale. */
  async deleteImage(key?: string | null): Promise<void> {
    if (!key) return;
    await this.delete(key);
    if (key.endsWith('.webp') && !key.endsWith('_thumb.webp')) await this.delete(key.replace(/\.webp$/, '_thumb.webp'));
  }

  /** Supprime une image publique (et sa miniature) à partir de son URL. */
  async deleteByUrl(url?: string | null): Promise<void> {
    const key = this.keyFromUrl(url);
    if (key) await this.deleteImage(key);
  }

  /** Clé de stockage à partir d'une URL publique (pour supprimer un ancien avatar…). */
  keyFromUrl(url?: string | null): string | null {
    if (!url) return null;
    if (isPrivateDocKey(url)) return url; // PDF privé : la base stocke directement la clé
    const prefixes = [`${this.publicApiUrl}/uploads/`, `${this.s3PublicUrl}/`];
    if (this.cloudinary) {
      const root = `${CLOUDINARY_CDN}/${this.cloudinary.cloudName}`;
      prefixes.push(`${root}/image/upload/`, `${root}/raw/upload/`);
    }
    for (const p of prefixes) {
      if (p.length > 1 && url.startsWith(p)) {
        // Cloudinary peut insérer un numéro de version (v1712345678/) devant la clé
        return url.slice(p.length).replace(/^(?:[a-z]{1,3}_[\w.:-]+(?:,[a-z]{1,3}_[\w.:-]+)*)\//, '').replace(/^v\d+\//, '') || null;
      }
    }
    return null;
  }

  // ================================================================ interne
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
    if (this.driver === 'cloudinary') {
      await this.cloudinaryUpload(key, body, contentType);
      return;
    }
    const full = path.join(this.uploadDir, key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, body);
  }

  private publicUrl(key: string): string {
    if (this.driver === 's3') return `${this.s3PublicUrl}/${key}`;
    if (this.driver === 'cloudinary') {
      const { resource } = this.cloudinaryTarget(key);
      // f_auto,q_auto : Cloudinary sert le format le plus léger supporté (AVIF/WebP) — pages plus rapides sur réseau mobile
      const optimize = resource === 'image' ? 'f_auto,q_auto/' : '';
      return `${CLOUDINARY_CDN}/${this.cloudinary!.cloudName}/${resource}/upload/${optimize}${key}`;
    }
    return `${this.publicApiUrl}/uploads/${key}`;
  }

  // ---------------------------------------------------------------- Cloudinary
  /**
   * Correspondance clé → ressource Cloudinary :
   * - image : public_id = clé sans « .webp » (l'extension est ajoutée à la livraison) ;
   * - PDF   : ressource « raw », public_id = clé complète (extension comprise) ;
   * - clés « private/… » : type de livraison « private » (aucune URL publique).
   */
  private cloudinaryTarget(key: string): { resource: CloudinaryResource; type: CloudinaryDelivery; publicId: string; format?: string } {
    const type: CloudinaryDelivery = key.startsWith('private/') ? 'private' : 'upload';
    if (/\.(webp|jpe?g|png|avif)$/i.test(key)) {
      const ext = key.slice(key.lastIndexOf('.') + 1).toLowerCase();
      return { resource: 'image', type, publicId: key.slice(0, key.lastIndexOf('.')), format: ext };
    }
    return { resource: 'raw', type, publicId: key };
  }

  /** Signature des requêtes Cloudinary : SHA-1 des paramètres triés + secret. */
  private cloudinarySign(params: Record<string, string | number>): string {
    const toSign = Object.keys(params)
      .filter((k) => params[k] !== undefined && params[k] !== '')
      .sort()
      .map((k) => `${k}=${params[k]}`)
      .join('&');
    return createHash('sha1').update(toSign + this.cloudinary!.apiSecret).digest('hex');
  }

  private cloudinarySigned(params: Record<string, string | number>): Record<string, string> {
    const signed: Record<string, string> = {};
    for (const [k, v] of Object.entries(params)) signed[k] = String(v);
    signed.api_key = this.cloudinary!.apiKey;
    signed.signature = this.cloudinarySign(params);
    return signed;
  }

  private async cloudinaryUpload(key: string, body: Buffer, contentType: string): Promise<void> {
    const { resource, type, publicId } = this.cloudinaryTarget(key);
    const params = this.cloudinarySigned({
      public_id: publicId,
      type,
      overwrite: 'true',
      timestamp: Math.floor(Date.now() / 1000),
    });
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(body)], { type: contentType }), path.basename(key));
    for (const [k, v] of Object.entries(params)) form.append(k, v);

    let res: Response;
    try {
      res = await fetch(`${CLOUDINARY_API}/${this.cloudinary!.cloudName}/${resource}/upload`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS),
      });
    } catch (e) {
      this.logger.error(`Cloudinary injoignable (${key}) : ${(e as Error).message}`);
      throw this.storageFailed();
    }
    if (!res.ok) {
      this.logger.error(`Cloudinary upload HTTP ${res.status} (${key}) : ${await this.cloudinaryError(res)}`);
      throw this.storageFailed();
    }
  }

  private async cloudinaryDestroy(key: string): Promise<void> {
    const { resource, type, publicId } = this.cloudinaryTarget(key);
    const params = this.cloudinarySigned({
      public_id: publicId,
      type,
      invalidate: 'true',
      timestamp: Math.floor(Date.now() / 1000),
    });
    const res = await fetch(`${CLOUDINARY_API}/${this.cloudinary!.cloudName}/${resource}/destroy`, {
      method: 'POST',
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} : ${await this.cloudinaryError(res)}`);
    const json = (await res.json().catch(() => ({}))) as { result?: string };
    // « not found » = déjà supprimé : ce n'est pas une erreur
    if (json.result && json.result !== 'ok' && json.result !== 'not found') throw new Error(json.result);
  }

  /** Lecture d'un document privé via l'URL de téléchargement signée (valable 5 min). */
  private async cloudinaryReadPrivate(key: string): Promise<Buffer> {
    const { resource, type, publicId, format } = this.cloudinaryTarget(key);
    const now = Math.floor(Date.now() / 1000);
    const params = this.cloudinarySigned({
      public_id: publicId,
      type,
      ...(format ? { format } : {}),
      timestamp: now,
      expires_at: now + 300,
    });
    const url = `${CLOUDINARY_API}/${this.cloudinary!.cloudName}/${resource}/download?${new URLSearchParams(params)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS) });
    if (res.status === 404) throw E.notFound();
    if (!res.ok) {
      this.logger.error(`Cloudinary lecture privée HTTP ${res.status} (${key}) : ${await this.cloudinaryError(res)}`);
      throw this.storageFailed();
    }
    return Buffer.from(await res.arrayBuffer());
  }

  private async cloudinaryError(res: Response): Promise<string> {
    const text = await res.text().catch(() => '');
    try {
      return (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? text.slice(0, 300);
    } catch {
      return text.slice(0, 300);
    }
  }

  private storageFailed(): AppException {
    return new AppException(HttpStatus.SERVICE_UNAVAILABLE, 'errors.upload.storageFailed');
  }
}
