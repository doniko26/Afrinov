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
  if (config.STORAGE_DRIVER === 'cloudinary' && !config.CLOUDINARY_URL) {
    for (const key of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET']) {
      if (!config[key]) errors.push(`${key} (ou CLOUDINARY_URL) est obligatoire avec STORAGE_DRIVER=cloudinary`);
    }
  }
  if (errors.length) {
    throw new Error(`Configuration invalide :\n - ${errors.join('\n - ')}`);
  }
  return config;
}
