/**
 * Configuration centralisée, lue depuis les variables d'environnement.
 * Les règles métier modifiables à chaud (durées, seuils, modération…)
 * sont dans la table AppSetting, pas ici.
 */
/**
 * Cloudinary : soit CLOUDINARY_URL=cloudinary://<clé>:<secret>@<cloud> (format du tableau de bord),
 * soit les trois variables CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET.
 */
function cloudinaryConfig() {
  const raw = (process.env.CLOUDINARY_URL ?? '').trim();
  if (raw) {
    try {
      const u = new URL(raw);
      return { cloudName: u.hostname, apiKey: decodeURIComponent(u.username), apiSecret: decodeURIComponent(u.password) };
    } catch {
      /* URL invalide : on retombe sur les variables séparées (la validation signalera l'erreur) */
    }
  }
  return {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME ?? '',
    apiKey: process.env.CLOUDINARY_API_KEY ?? '',
    apiSecret: process.env.CLOUDINARY_API_SECRET ?? '',
  };
}

/** Variable d'environnement sans les espaces ni les guillemets collés par erreur (`""` ou `"valeur"`). */
const env = (name: string) => (process.env[name] ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();

const configuration = () => ({
  env: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '4000', 10),
  apiPrefix: process.env.API_PREFIX ?? 'api/v1',
  publicApiUrl: (process.env.PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, ''),
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  // documentation interactive : ouverte en développement, fermée en production (SWAGGER_ENABLED=true pour la rouvrir)
  swaggerEnabled: (process.env.SWAGGER_ENABLED ?? (process.env.NODE_ENV === 'production' || process.env.RENDER ? 'false' : 'true')) === 'true',
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
    refreshTtlDays: parseInt(process.env.JWT_REFRESH_TTL_DAYS ?? '30', 10),
  },
  tokenPepper: process.env.TOKEN_PEPPER ?? '',
  // code par e-mail à la connexion des administrateurs : activé sauf si ADMIN_2FA=false (secours si les e-mails tombent en panne)
  admin2fa: (process.env.ADMIN_2FA ?? 'true').trim().toLowerCase() !== 'false',
  google: {
    clientIds: (process.env.GOOGLE_CLIENT_IDS ?? '')
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean),
  },
  storage: {
    driver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3' | 'cloudinary',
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
    cloudinary: cloudinaryConfig(),
  },
  mail: {
    host: env('SMTP_HOST'),
    port: parseInt(env('SMTP_PORT') || '587', 10),
    secure: env('SMTP_SECURE') === 'true',
    user: env('SMTP_USER'),
    pass: env('SMTP_PASS'),
    from: env('MAIL_FROM') || 'Occa’Z Market <no-reply@afrinov.com>',
    // Resend (API HTTPS) : clé d'envoi ; l'expéditeur MAIL_FROM doit être sur un domaine vérifié dans Resend
    resendApiKey: env('RESEND_API_KEY'),
    // Gmail via l'API HTTPS (port 443) : fonctionne sur Render gratuit, où le SMTP est bloqué
    gmail: {
      clientId: env('GMAIL_CLIENT_ID'),
      clientSecret: env('GMAIL_CLIENT_SECRET'),
      refreshToken: env('GMAIL_REFRESH_TOKEN'),
      user: env('GMAIL_USER'),
    },
    // Brevo (secours, ou service principal) : clé API sans expiration, envoi en HTTPS
    brevo: {
      apiKey: env('BREVO_API_KEY'),
      sender: env('BREVO_SENDER_EMAIL') || env('GMAIL_USER'),
    },
  },
  sms: { driver: process.env.SMS_DRIVER ?? 'log' },
  // Vérification du numéro par WhatsApp (API Cloud de Meta). Laisser vide = fonction désactivée.
  whatsapp: {
    businessNumber: env('WHATSAPP_NUMBER').replace(/\D/g, ''), // numéro WhatsApp d'Occa’Z Market, avec indicatif
    phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID'),
    token: env('WHATSAPP_TOKEN'),
    appSecret: env('WHATSAPP_APP_SECRET'),
    verifyToken: env('WHATSAPP_VERIFY_TOKEN'),
    template: env('WHATSAPP_TEMPLATE'), // modèle « Authentification » (mode payant seulement)
    apiUrl: (env('WHATSAPP_API_URL') || 'https://graph.facebook.com/v26.0').replace(/\/$/, ''),
  },
  // Paiement en ligne (Mobile Money + carte) : https://cinetpay.com — laisser vide pour rester en paiement manuel
  cinetpay: {
    apiKey: process.env.CINETPAY_API_KEY ?? '',
    siteId: process.env.CINETPAY_SITE_ID ?? '',
  },
  // Paiement par carte depuis l'étranger (EUR, USD…) : https://stripe.com — laisser vide si non utilisé
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY ?? '',
  },
  // Supervision : les erreurs serveur (5xx) sont aussi envoyées à ce webhook (Slack, Discord, Make…) si renseigné
  errorWebhookUrl: process.env.ERROR_WEBHOOK_URL ?? '',
  // URL publique du site web (liens partageables des annonces)
  siteUrl: (process.env.PUBLIC_SITE_URL ?? '').replace(/\/$/, ''),
  push: {
    enabled: (process.env.PUSH_ENABLED ?? 'true') === 'true',
    // Optionnel : jeton d'accès Expo si la « sécurité push renforcée » est activée sur le projet EAS
    expoAccessToken: process.env.EXPO_ACCESS_TOKEN ?? '',
  },
});

export default configuration;
export type AppConfig = ReturnType<typeof configuration>;
