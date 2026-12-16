import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { MailService } from '../../src/modules/mail/mail.service';
import { MailCapture } from './mail-capture';

/** Sobe a aplicação real (mesma configuração do main.ts) contra o banco de teste, com o schema recriado pelas migrations. */
export async function createTestApp(
  options: { controllers?: Type[]; realMail?: boolean } = {},
): Promise<{ app: NestExpressApplication; dataSource: DataSource; mail: MailCapture }> {
  // controllers extras: só para testes (ex.: rotas de sondagem de perfil/contexto).
  const builder = Test.createTestingModule({ imports: [AppModule], controllers: options.controllers ?? [] });
  // E-mails ficam em memória (nada é enviado), a menos que o teste peça o SMTP de verdade.
  const mail = new MailCapture();
  if (!options.realMail) builder.overrideProvider(MailService).useValue(mail);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ bodyParser: false, logger: ['error'] });
  configureApp(app);
  await app.init();

  const dataSource = app.get(DataSource);
  await dataSource.dropDatabase();
  await dataSource.runMigrations();
  return { app, dataSource, mail };
}

export { truncateAllTables as truncateAll } from './fixtures';
