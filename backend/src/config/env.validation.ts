/**
 * Validation minimale au démarrage : l'API refuse de démarrer
 * si un secret critique manque ou est trop faible.
 */
export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const errors: string[] = [];
  const required = ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'TOKEN_PEPPER'];
  for (const key of required) {
    if (!config[key] || String(config[key]).trim() === '') errors.push(`${key} est obligatoire`);
  }
  const isProd = config.NODE_ENV === 'production';
  for (const key of ['JWT_ACCESS_SECRET', 'TOKEN_PEPPER']) {
    const value = String(config[key] ?? '');
    if (isProd && (value.length < 32 || value.startsWith('change-me'))) {
      errors.push(`${key} doit contenir au moins 32 caractères aléatoires en production`);
    }
  }
  if (config.STORAGE_DRIVER === 's3') {
    for (const key of ['S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY', 'S3_PUBLIC_URL']) {
      if (!config[key]) errors.push(`${key} est obligatoire avec STORAGE_DRIVER=s3`);
    }
  }
  const driver = String(config.STORAGE_DRIVER ?? 'local');
  if (!['local', 's3', 'cloudinary'].includes(driver)) {
    errors.push(`STORAGE_DRIVER invalide (« ${driver} ») : local, cloudinary ou s3`);
  }
  if (driver === 'cloudinary') {
    const url = String(config.CLOUDINARY_URL ?? '').trim();
    const split = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'].every((k) => String(config[k] ?? '').trim());
    if (url && !/^cloudinary:\/\/[^:@\s]+:[^@\s]+@[^\s/]+$/.test(url)) {
      errors.push('CLOUDINARY_URL invalide : format attendu cloudinary://<api_key>:<api_secret>@<cloud_name>');
    } else if (!url && !split) {
      errors.push('STORAGE_DRIVER=cloudinary : CLOUDINARY_URL (ou CLOUDINARY_CLOUD_NAME / _API_KEY / _API_SECRET) est obligatoire');
    }
  }
  if (errors.length) {
    throw new Error(`Configuration invalide :\n - ${errors.join('\n - ')}`);
  }
  return config;
}
