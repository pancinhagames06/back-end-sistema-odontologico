import { DataSourceOptions } from 'typeorm';
import { AppConfig } from '../config/configuration';
import { Company } from '../modules/companies/entities/company.entity';
import { UserCompany } from '../modules/users/entities/user-company.entity';
import { User } from '../modules/users/entities/user.entity';
import { CreateCompaniesAndUsers1765890000000 } from '../database/migrations/1765890000000-CreateCompaniesAndUsers';

export const ENTITIES = [Company, User, UserCompany];
export const MIGRATIONS = [CreateCompaniesAndUsers1765890000000];

/** Opções comuns à aplicação e à CLI de migrations. synchronize fica SEMPRE desligado. */
export function buildTypeOrmOptions(db: AppConfig['database']): DataSourceOptions {
  return {
    type: 'mysql',
    host: db.host,
    port: db.port,
    username: db.username,
    password: db.password,
    database: db.database,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    synchronize: false,
    migrationsRun: false,
    timezone: 'Z',
    charset: 'utf8mb4_0900_ai_ci',
    logging: ['error', 'warn'],
    extra: { allowPublicKeyRetrieval: db.allowPublicKeyRetrieval },
  };
}
