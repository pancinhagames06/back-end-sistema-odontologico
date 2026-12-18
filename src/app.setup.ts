import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppConfig } from './config/configuration';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { validationExceptionFactory } from './common/filters/validation-exception.factory';

export const API_PREFIX = 'api/v1';

/** Configuração HTTP compartilhada entre main.ts e os testes e2e (para testar exatamente o que roda). */
export function configureApp(app: NestExpressApplication): INestApplication {
  const config = app.get<ConfigService<AppConfig, true>>(ConfigService);

  app.setGlobalPrefix(API_PREFIX);
  app.disable('x-powered-by');
  // Limite de payload: JSON pequeno. Uploads de arquivo terão rotas próprias (multipart) com limite próprio.
  app.useBodyParser('json', { limit: '100kb' });
  // Lê o cookie httpOnly do refresh token (rotas /auth).
  app.use(cookieParser());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true, // ex.: company_id no corpo é recusado
      transform: true,
      // Coleta todos os erros de cada campo; validation-exception.factory escolhe a mensagem mais útil.
      stopAtFirstError: false,
      exceptionFactory: validationExceptionFactory,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  const origins = config.get('corsOrigins', { infer: true });
  app.enableCors({
    origin: origins.length > 0 ? origins : false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    // Necessário para o navegador enviar/receber o cookie de refresh. Exige origens explícitas (nunca '*').
    credentials: true,
    maxAge: 600,
  });

  if (config.get('nodeEnv', { infer: true }) !== 'production') {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Sistema Odontológico — API')
        .setDescription('API do TCC. Erros seguem o formato { statusCode, code, message, fields?, path, timestamp }.')
        .setVersion('0.1.0')
        .addBearerAuth()
        .addCookieAuth('odonto_refresh')
        .build(),
    );
    SwaggerModule.setup('docs', app, document, { jsonDocumentUrl: 'docs/openapi.json' });
  }

  app.enableShutdownHooks();
  return app;
}
