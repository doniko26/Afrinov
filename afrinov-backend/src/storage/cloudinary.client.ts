import { createHash } from 'crypto';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

type ResourceType = 'image' | 'raw';
type Params = Record<string, string | number | undefined>;

/** Signature Cloudinary : SHA-1 des paramètres triés (a=1&b=2) suivis du secret. */
export function signParams(params: Params, secret: string): string {
  const toSign = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return createHash('sha1').update(toSign + secret).digest('hex');
}

/** Les PDF (CV) sont des fichiers « raw », tout le reste des images. */
function resourceOf(key: string): ResourceType {
  return key.toLowerCase().endsWith('.pdf') ? 'raw' : 'image';
}

/** Les images n'ont pas d'extension dans leur public_id ; les fichiers raw la gardent. */
function publicIdOf(key: string): string {
  return resourceOf(key) === 'raw' ? key : key.replace(/\.[a-z0-9]+$/i, '');
}

/**
 * Client Cloudinary minimal (API REST, sans SDK) : envoi, suppression et téléchargement signé.
 * - fichiers publics  → type « upload » (URL publique de la CDN)
 * - documents privés  → type « authenticated » (jamais accessibles sans signature)
 */
export class CloudinaryClient {
  private readonly api: string;

  constructor(private readonly cfg: CloudinaryConfig) {
    this.api = `https://api.cloudinary.com/v1_1/${cfg.cloudName}`;
  }

  publicUrl(key: string): string {
    return `https://res.cloudinary.com/${this.cfg.cloudName}/${resourceOf(key)}/upload/${key}`;
  }

  urlPrefixes(): string[] {
    return ['image', 'raw'].map((r) => `https://res.cloudinary.com/${this.cfg.cloudName}/${r}/upload/`);
  }

  async upload(key: string, body: Buffer, contentType: string, priv = false): Promise<void> {
    const params: Params = {
      public_id: publicIdOf(key),
      timestamp: Math.floor(Date.now() / 1000),
      type: priv ? 'authenticated' : undefined,
    };
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(body)], { type: contentType }), key.split('/').pop());
    form.append('api_key', this.cfg.apiKey);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) form.append(k, String(v));
    form.append('signature', signParams(params, this.cfg.apiSecret));
    const res = await fetch(`${this.api}/${resourceOf(key)}/upload`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Cloudinary upload ${res.status} : ${(await res.text()).slice(0, 300)}`);
  }

  async destroy(key: string, priv = false): Promise<void> {
    const params: Params = {
      public_id: publicIdOf(key),
      timestamp: Math.floor(Date.now() / 1000),
      type: priv ? 'authenticated' : undefined,
      invalidate: 'true',
    };
    const form = new URLSearchParams({ api_key: this.cfg.apiKey, signature: signParams(params, this.cfg.apiSecret) });
    for (const [k, v] of Object.entries(params)) if (v !== undefined) form.append(k, String(v));
    const res = await fetch(`${this.api}/${resourceOf(key)}/destroy`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`Cloudinary destroy ${res.status} : ${(await res.text()).slice(0, 300)}`);
  }

  /** Télécharge un document privé (type « authenticated ») via une URL signée à usage immédiat. */
  async downloadPrivate(key: string): Promise<Buffer> {
    const params: Params = {
      public_id: publicIdOf(key),
      format: 'webp',
      type: 'authenticated',
      timestamp: Math.floor(Date.now() / 1000),
    };
    const qs = new URLSearchParams({ api_key: this.cfg.apiKey, signature: signParams(params, this.cfg.apiSecret) });
    for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.append(k, String(v));
    const res = await fetch(`${this.api}/image/download?${qs.toString()}`, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`Cloudinary download ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
}
