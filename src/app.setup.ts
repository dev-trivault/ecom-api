import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { FIRM_COOKIES } from './common/auth/cookies.js';
import type { Env } from './config/env.js';

// Vercel's compiler reads helmet's CommonJS types here and rejects a direct call. At runtime it is the same function.
const securityHeaders = helmet as unknown as () => RequestHandler;

/**
 * HTTP-level configuration shared by main.ts and the e2e tests, so tests exercise the
 * exact same prefix, versioning, validation and middleware as production.
 */
export function configureApp(app: NestExpressApplication) {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  if (config.get('TRUST_PROXY', { infer: true })) app.set('trust proxy', true);

  app.use(securityHeaders());
  app.use(cookieParser());
  const corsOrigins = config.get('CORS_ORIGINS', { infer: true });
  app.enableCors({ origin: corsOrigins.length ? corsOrigins : false, credentials: true });

  // Routes look like /api/v1/products. Health is unversioned: /api/health
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Ecom Business API')
        .setDescription(
          'Inventory management API. Log in with POST /api/v1/auth/login (or /api/v1/admin/auth/login for the Admin routes), copy `accessToken` and click Authorize.',
        )
        .setVersion('1.0')
        .addBearerAuth()
        .addCookieAuth(FIRM_COOKIES.access)
        .build(),
    );
    SwaggerModule.setup('docs', app, document, {
      jsonDocumentUrl: 'docs/json',
      swaggerOptions: { persistAuthorization: true, docExpansion: 'none', tagsSorter: 'alpha' },
    });
  }
}
