/**
 * Configuration centralisée, lue depuis les variables d'environnement.
 * Les règles métier modifiables à chaud (durées, seuils, modération…)
 * sont dans la table AppSetting, pas ici.
 */
const configuration = () => ({
  env: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '4000', 10),
  apiPrefix: process.env.API_PREFIX ?? 'api/v1',
  publicApiUrl: (process.env.PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, ''),
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  swaggerEnabled: (process.env.SWAGGER_ENABLED ?? 'true') === 'true',
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    refreshTtlDays: parseInt(process.env.JWT_REFRESH_TTL_DAYS ?? '30', 10),
  },
  tokenPepper: process.env.TOKEN_PEPPER ?? '',
  google: {
    clientIds: (process.env.GOOGLE_CLIENT_IDS ?? '')
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean),
  },
  storage: {
    driver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3',
    uploadDir: process.env.UPLOAD_DIR ?? './uploads',
    privateUploadDir: process.env.PRIVATE_UPLOAD_DIR ?? './private-uploads',
    s3: {
      endpoint: process.env.S3_ENDPOINT || undefined,
      region: process.env.S3_REGION ?? 'auto',
      bucket: process.env.S3_BUCKET ?? '',
      accessKey: process.env.S3_ACCESS_KEY ?? '',
      secretKey: process.env.S3_SECRET_KEY ?? '',
      publicUrl: (process.env.S3_PUBLIC_URL ?? '').replace(/\/$/, ''),
    },
  },
  mail: {
    host: process.env.SMTP_HOST ?? '',
    port: parseInt(process.env.SMTP_PORT ?? '587', 10),
    secure: (process.env.SMTP_SECURE ?? 'false') === 'true',
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.MAIL_FROM ?? 'AFRINOV <no-reply@afrinov.com>',
  },
  sms: { driver: process.env.SMS_DRIVER ?? 'log' },
  push: {
    enabled: (process.env.PUSH_ENABLED ?? 'true') === 'true',
    // Optionnel : jeton d'accès Expo si la « sécurité push renforcée » est activée sur le projet EAS
    expoAccessToken: process.env.EXPO_ACCESS_TOKEN ?? '',
  },
});

export default configuration;
export type AppConfig = ReturnType<typeof configuration>;
