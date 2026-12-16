import type { DataSource } from 'typeorm';
import type { RequestContext } from '../../src/common/tenancy/request-context';
import { RequestContextStore } from '../../src/common/tenancy/request-context';
import { Company, CompanyStatus } from '../../src/modules/companies/entities/company.entity';
import { PatientAccount } from '../../src/modules/patients/entities/patient-account.entity';
import { Patient } from '../../src/modules/patients/entities/patient.entity';
import { UserCompany } from '../../src/modules/users/entities/user-company.entity';
import { User, UserRole, UserStatus } from '../../src/modules/users/entities/user.entity';

export interface World {
  companyA: Company;
  companyB: Company;
  adminA: User;
  dentistA: User;
  dentistA2: User;
  dentistB: User;
  inactiveDentistA: User;
  orphanDentist: User;
  client: User;
  patientA1: Patient;
  patientA2: Patient;
  patientB1: Patient;
  ctxA: RequestContext;
  ctxA2: RequestContext;
  ctxB: RequestContext;
}

/**
 * Duas clínicas com equipes e pacientes. A semente grava direto pelo DataSource (sem escopo) — só em teste.
 * O paciente A1 e o B1 têm o MESMO CPF (permitido: cadastro por clínica) e a mesma conta de cliente.
 */
export async function seedWorld(db: DataSource): Promise<World> {
  const company = (tradeName: string, cnpj: string) =>
    db.getRepository(Company).save(
      db.getRepository(Company).create({
        legalName: `${tradeName} Ltda.`,
        tradeName,
        cnpj,
        email: `${cnpj}@clinica.test`,
        phone: null,
        status: CompanyStatus.Active,
      }),
    );
  const companyA = await company('Clínica A', '00000000000191');
  const companyB = await company('Clínica B', '12ABC34501DE35');

  const user = (name: string, role: UserRole, status = UserStatus.Active) =>
    db.getRepository(User).save(
      db.getRepository(User).create({
        name,
        email: `${name.toLowerCase().replace(/\s+/g, '.')}@teste.test`,
        passwordHash: 'x',
        role,
        status,
      }),
    );
  const link = (u: User, c: Company) =>
    db.getRepository(UserCompany).save(db.getRepository(UserCompany).create({ userId: u.id, companyId: c.id }));

  const adminA = await user('Admin A', UserRole.Admin);
  const dentistA = await user('Dentista A', UserRole.Dentist);
  const dentistA2 = await user('Dentista A2', UserRole.Dentist);
  const dentistB = await user('Dentista B', UserRole.Dentist);
  const inactiveDentistA = await user('Dentista Inativo', UserRole.Dentist, UserStatus.Inactive);
  const orphanDentist = await user('Dentista Sem Clinica', UserRole.Dentist);
  const client = await user('Cliente X', UserRole.Client);
  for (const [u, c] of [
    [adminA, companyA],
    [dentistA, companyA],
    [dentistA2, companyA],
    [inactiveDentistA, companyA],
    [dentistB, companyB],
  ] as const) {
    await link(u, c);
  }

  const patient = (c: Company, name: string, cpf: string) =>
    db.getRepository(Patient).save(
      db.getRepository(Patient).create({ companyId: c.id, name, email: `${cpf}@p.test`, cpf, phone: null, birthDate: null }),
    );
  const patientA1 = await patient(companyA, 'Maria Souza', '11111111111');
  const patientA2 = await patient(companyA, 'João Lima', '22222222222');
  const patientB1 = await patient(companyB, 'Maria Souza', '11111111111');

  for (const p of [patientA1, patientB1]) {
    await db.getRepository(PatientAccount).save(
      db.getRepository(PatientAccount).create({ userId: client.id, patientId: p.id, companyId: p.companyId }),
    );
  }

  const ctx = (u: User, c: Company): RequestContext => ({ userId: u.id, role: u.role, companyId: c.id, patientIds: [] });
  return {
    companyA,
    companyB,
    adminA,
    dentistA,
    dentistA2,
    dentistB,
    inactiveDentistA,
    orphanDentist,
    client,
    patientA1,
    patientA2,
    patientB1,
    ctxA: ctx(dentistA, companyA),
    ctxA2: ctx(dentistA2, companyA),
    ctxB: ctx(dentistB, companyB),
  };
}

/** Executa fn com o contexto informado (como se fosse a requisição autenticada desse usuário). */
export const as = <T>(ctx: RequestContext, fn: () => Promise<T>): Promise<T> => RequestContextStore.run(ctx, fn);

export async function truncateAllTables(db: DataSource): Promise<void> {
  const rows: Array<{ TABLE_NAME: string }> = await db.query(
    `SELECT TABLE_NAME FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' AND TABLE_NAME <> 'migrations'`,
  );
  await db.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const { TABLE_NAME } of rows) await db.query(`TRUNCATE TABLE \`${TABLE_NAME}\``);
  await db.query('SET FOREIGN_KEY_CHECKS = 1');
}
