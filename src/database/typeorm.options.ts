import { DataSourceOptions } from 'typeorm';
import { AppConfig } from '../config/configuration';
import { Company } from '../modules/companies/entities/company.entity';
import { UserCompany } from '../modules/users/entities/user-company.entity';
import { User } from '../modules/users/entities/user.entity';
import { DentistProfile } from '../modules/users/entities/dentist-profile.entity';
import { Patient } from '../modules/patients/entities/patient.entity';
import { PatientAccount } from '../modules/patients/entities/patient-account.entity';
import { Anamnesis } from '../modules/patients/entities/anamnesis.entity';
import { Procedure } from '../modules/procedures/entities/procedure.entity';
import { Report } from '../modules/reports/entities/report.entity';
import { ReportTooth } from '../modules/reports/entities/report-tooth.entity';
import { ContractTemplate } from '../modules/contract-templates/entities/contract-template.entity';
import { AuditLog } from '../modules/audit/entities/audit-log.entity';
import { AuthRefreshToken } from '../modules/auth/entities/auth-refresh-token.entity';
import { AuthSession } from '../modules/auth/entities/auth-session.entity';
import { PasswordResetToken } from '../modules/auth/entities/password-reset-token.entity';
import { CreateCompaniesAndUsers1765890000000 } from './migrations/1765890000000-CreateCompaniesAndUsers';
import { CreateClinicalTables1765900000000 } from './migrations/1765900000000-CreateClinicalTables';
import { CreateAuthSessions1765910000000 } from './migrations/1765910000000-CreateAuthSessions';
import { AddReceptionistRole1765920000000 } from './migrations/1765920000000-AddReceptionistRole';
import { AddUserPhoto1765930000000 } from './migrations/1765930000000-AddUserPhoto';

export const ENTITIES = [
  Company,
  User,
  UserCompany,
  DentistProfile,
  Patient,
  PatientAccount,
  Anamnesis,
  Procedure,
  Report,
  ReportTooth,
  ContractTemplate,
  AuditLog,
  AuthSession,
  AuthRefreshToken,
  PasswordResetToken,
];
export const MIGRATIONS = [
  CreateCompaniesAndUsers1765890000000,
  CreateClinicalTables1765900000000,
  CreateAuthSessions1765910000000,
  AddReceptionistRole1765920000000,
  AddUserPhoto1765930000000,
];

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
    // Colunas DATE (ex.: nascimento) chegam como texto 'YYYY-MM-DD'. Sem isso o driver cria um Date à meia-noite
    // UTC e a data "volta um dia" em computadores com fuso negativo (ex.: São Paulo).
    dateStrings: ['DATE'],
    charset: 'utf8mb4_0900_ai_ci',
    // Sem 'error'/'query': o TypeORM registraria a SQL com os parâmetros (CPF, e-mail, dados de saúde).
    // Erros de banco são registrados pelo HttpExceptionFilter só com o código (ex.: ER_DUP_ENTRY).
    logging: ['warn', 'migration'],
    extra: { allowPublicKeyRetrieval: db.allowPublicKeyRetrieval },
  };
}
