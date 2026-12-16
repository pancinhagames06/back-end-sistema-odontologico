import type { NestExpressApplication } from '@nestjs/platform-express';
import type { DataSource } from 'typeorm';
import { MIGRATIONS } from '../src/database/typeorm.options';
import { createTestApp } from './utils/test-app';

const EXPECTED_TABLES = [
  'anamneses',
  'audit_logs',
  'auth_refresh_tokens',
  'auth_sessions',
  'companies',
  'contract_templates',
  'dentist_profiles',
  'password_reset_tokens',
  'patient_accounts',
  'patients',
  'procedures',
  'report_teeth',
  'reports',
  'user_companies',
  'users',
];

describe('Migrations', () => {
  let app: NestExpressApplication;
  let db: DataSource;

  beforeAll(async () => {
    ({ app, dataSource: db } = await createTestApp()); // banco limpo + todas as migrations
  });
  afterAll(async () => {
    await app.close();
  });

  const tables = async () =>
    (
      await db.query<Array<{ TABLE_NAME: string }>>(
        `SELECT TABLE_NAME FROM information_schema.TABLES
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> 'migrations' ORDER BY TABLE_NAME`,
      )
    ).map((r) => r.TABLE_NAME);

  it('banco vazio + migrations = schema completo', async () => {
    expect(await tables()).toEqual(EXPECTED_TABLES);
    expect(await db.showMigrations()).toBe(false); // nenhuma pendente
  });

  it('todas as migrations podem ser desfeitas e refeitas', async () => {
    for (let i = 0; i < MIGRATIONS.length; i += 1) await db.undoLastMigration();
    expect(await tables()).toEqual([]);
    await db.runMigrations();
    expect(await tables()).toEqual(EXPECTED_TABLES);
  });

  it('synchronize está desligado (schema só muda por migration)', () => {
    expect(db.options.synchronize).toBe(false);
    expect(db.options.migrationsRun).toBe(false);
  });
});
