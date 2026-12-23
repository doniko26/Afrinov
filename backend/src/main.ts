import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { StorageService } from './storage/storage.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true, rawBody: true }); // corps brut : signature des webhooks
  const config = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  app.set('trust proxy', 1); // derrière Nginx / un load balancer : IP réelle pour le rate-limit
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(compression());
  app.useBodyParser('json', { limit: '1mb' });

  // CORS : en production, seul le site officiel peut appeler l'API depuis un navigateur (les applications mobiles ne sont pas concernées).
  // CORS_ORIGINS (liste séparée par des virgules) le remplace ; en développement, tout est permis tant qu'elle est vide.
  const configured = config.get<string[]>('corsOrigins') ?? [];
  const production = config.get<string>('env') === 'production' || Boolean(process.env.RENDER);
  const origins = configured.length ? configured : production ? ['https://market.occaz.sarl'] : [];
  app.enableCors({
    origin: origins.length ? origins : true,
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'x-lang', 'x-currency', 'Accept-Language'],
  });

  app.setGlobalPrefix(config.get<string>('apiPrefix') ?? 'api/v1');
  // la validation globale (ValidationPipe) est déclarée dans AppModule (APP_PIPE)

  // fichiers publics en stockage local uniquement (en production : Cloudinary ou S3/R2 + CDN)
  if ((config.get<string>('storage.driver') ?? 'local') === 'local') {
    app.useStaticAssets(app.get(StorageService).localUploadDir, {
      prefix: '/uploads/',
      maxAge: '365d',
      immutable: true,
      index: false,
      dotfiles: 'deny',
    });
  }

  if (config.get<boolean>('swaggerEnabled')) {
    const doc = new DocumentBuilder()
      .setTitle('Occa’Z Market API')
      .setDescription(
        "Marketplace d'annonces pour l'Afrique de l'Ouest — immobilier, véhicules, emploi, services, livraison. " +
          'En-têtes : x-lang (fr|en|pt), x-currency (XOF, GNF, NGN…).',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, doc), {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  app.enableShutdownHooks();
  const port = config.get<number>('port') ?? 4000;
  await app.listen(port, '0.0.0.0');
  logger.log(`Occa’Z Market API prête sur http://localhost:${port}/${config.get<string>('apiPrefix')}`);
  if (config.get<boolean>('swaggerEnabled')) logger.log(`Documentation : http://localhost:${port}/docs`);
}

void bootstrap();
