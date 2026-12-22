/**
 * [22/12/2026] Liens d'application Android (« App Links ») : prouve à Android que market.occaz.sarl appartient à l'appli
 * `sarl.occaz.market`, pour que les liens https://market.occaz.sarl/a/… s'ouvrent directement dans l'appli (sinon sur le site).
 *
 * Empreintes SHA-256 du certificat de signature, séparées par des virgules, dans la variable d'environnement
 * ANDROID_SHA256_FINGERPRINTS (Vercel) : celle de la clé EAS (APK du site) ET celle de la clé de signature Google Play.
 * Format : AA:BB:CC:… (32 octets). Sans variable, la liste est vide (les liens s'ouvrent sur le site, rien ne casse).
 */
export const dynamic = 'force-dynamic';

const PACKAGE = process.env.ANDROID_PACKAGE?.trim() || 'sarl.occaz.market';

export function GET() {
  const fingerprints = (process.env.ANDROID_SHA256_FINGERPRINTS ?? '')
    .split(/[,\s;]+/)
    .map((f) => f.trim().toUpperCase())
    .filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  const body = fingerprints.length
    ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: PACKAGE, sha256_cert_fingerprints: fingerprints } }]
    : [];
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
  });
}
