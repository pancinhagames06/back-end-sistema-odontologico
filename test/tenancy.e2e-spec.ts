import type { NestExpressApplication } from '@nestjs/platform-express';
import { setTimeout as sleep } from 'node:timers/promises';
import { QueryFailedError, type DataSource } from 'typeorm';
import {
  MissingRequestContextError,
  RequestContextStore,
  TenantViolationError,
} from '../src/common/tenancy/request-context';
import { TenantContextResolver } from '../src/common/tenancy/tenant-context.resolver';
import { AuditService } from '../src/modules/audit/audit.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { Company, CompanyStatus } from '../src/modules/companies/entities/company.entity';
import { ContractTemplatesRepository } from '../src/modules/contract-templates/contract-templates.repository';
import { Pregnancy, Smoking } from '../src/modules/patients/entities/anamnesis.entity';
import { Patient } from '../src/modules/patients/entities/patient.entity';
import { AnamnesesRepository, PatientAccountsRepository, PatientsRepository } from '../src/modules/patients/patients.repository';
import { ProcedureStatus } from '../src/modules/procedures/entities/procedure.entity';
import { ProceduresRepository } from '../src/modules/procedures/procedures.repository';
import { ReportTeethRepository, ReportsRepository } from '../src/modules/reports/reports.repository';
import { as, seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

/** Código do erro do MySQL que uma QueryFailedError carrega. */
async function mysqlError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof QueryFailedError) return (error.driverError as { code: string }).code;
    throw error;
  }
  throw new Error('Esperava um erro do banco, mas a operação foi aceita.');
}

describe('Isolamento por clínica (multi-tenancy)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  let patients: PatientsRepository;
  let anamneses: AnamnesesRepository;
  let accounts: PatientAccountsRepository;
  let procedures: ProceduresRepository;
  let reports: ReportsRepository;
  let teeth: ReportTeethRepository;
  let templates: ContractTemplatesRepository;

  beforeAll(async () => {
    ({ app, dataSource: db } = await createTestApp());
    patients = app.get(PatientsRepository);
    anamneses = app.get(AnamnesesRepository);
    accounts = app.get(PatientAccountsRepository);
    procedures = app.get(ProceduresRepository);
    reports = app.get(ReportsRepository);
    teeth = app.get(ReportTeethRepository);
    templates = app.get(ContractTemplatesRepository);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await truncateAllTables(db);
    w = await seedWorld(db);
  });

  const newReport = (data: Partial<{ patientId: string; dentistId: string; procedureId: string | null }>) =>
    reports.create({
      patientId: w.patientA1.id,
      dentistId: w.dentistA.id,
      procedureId: null,
      title: 'Consulta',
      category: 'Atendimento',
      assessment: 'Sem alterações.',
      sharedWithPatient: false,
      contractSignedAt: new Date(),
      ...data,
    });

  const newProcedure = (data: Partial<{ patientId: string; dentistId: string }>) =>
    procedures.create({
      patientId: w.patientA1.id,
      dentistId: w.dentistA.id,
      title: 'Canal',
      status: ProcedureStatus.InProgress,
      contractSignedAt: new Date(),
      ...data,
    });

  describe('leitura', () => {
    it('clínica A lista só os pacientes de A; clínica B só os de B', async () => {
      const inA = await as(w.ctxA, () => patients.find({ order: { name: 'ASC' } }));
      const inB = await as(w.ctxB, () => patients.find());
      expect(inA.map((p) => p.id).sort()).toEqual([w.patientA1.id, w.patientA2.id].sort());
      expect(inB.map((p) => p.id)).toEqual([w.patientB1.id]);
    });

    it('A não encontra paciente de B pelo id (como se não existisse)', async () => {
      await as(w.ctxA, async () => {
        expect(await patients.findById(w.patientB1.id)).toBeNull();
        expect(await patients.exists({ id: w.patientB1.id })).toBe(false);
        expect(await patients.count({ id: w.patientB1.id })).toBe(0);
      });
    });

    it('condições "OU" também ficam presas à clínica (mesmo CPF existe em B)', async () => {
      const found = await as(w.ctxA, () => patients.find({ where: [{ cpf: '11111111111' }, { name: 'Maria Souza' }] }));
      expect(found.map((p) => p.id)).toEqual([w.patientA1.id]);
    });

    it('filtro com company_id de outra clínica é recusado', async () => {
      await expect(as(w.ctxA, () => patients.find({ where: { companyId: w.companyB.id } }))).rejects.toBeInstanceOf(
        TenantViolationError,
      );
    });
  });

  describe('escrita', () => {
    it('criação recebe o company_id do contexto', async () => {
      const saved = await as(w.ctxA, () =>
        patients.save(patients.create({ name: 'Novo', email: 'n@p.test', cpf: '33333333333' })),
      );
      const [row] = await db.query<Array<{ company_id: string }>>('SELECT company_id FROM patients WHERE id = ?', [saved.id]);
      expect(row.company_id).toBe(w.companyA.id);
    });

    it('company_id de outra clínica no dado de criação é recusado', () => {
      expect(() =>
        RequestContextStore.run(w.ctxA, () =>
          patients.create({ name: 'X', email: 'x@p.test', cpf: '44444444444', companyId: w.companyB.id }),
        ),
      ).toThrow(TenantViolationError);
    });

    it('A não altera paciente de B (0 linhas afetadas, B intacto)', async () => {
      const affected = await as(w.ctxA, () => patients.updateById(w.patientB1.id, { name: 'Invadido' }));
      expect(affected).toBe(0);
      const b = await db.getRepository(Patient).findOneByOrFail({ id: w.patientB1.id });
      expect(b.name).toBe('Maria Souza');
    });

    it('save com id forjado de um registro de B é recusado (B intacto)', async () => {
      const forged = Object.assign(new Patient(), { ...w.patientB1, companyId: w.companyA.id, name: 'Invadido' });
      await expect(as(w.ctxA, () => patients.save(forged))).rejects.toBeInstanceOf(TenantViolationError);
      const b = await db.getRepository(Patient).findOneByOrFail({ id: w.patientB1.id });
      expect(b).toMatchObject({ name: 'Maria Souza', companyId: w.companyB.id });
    });

    it('não é possível mover um registro para outra clínica', async () => {
      await as(w.ctxA, async () => {
        const mine = await patients.findById(w.patientA1.id);
        mine!.companyId = w.companyB.id;
        await expect(patients.save(mine!)).rejects.toBeInstanceOf(TenantViolationError);
        await expect(patients.updateById(w.patientA1.id, { companyId: w.companyB.id })).rejects.toBeInstanceOf(
          TenantViolationError,
        );
      });
    });
  });

  describe('sem contexto válido, nada roda', () => {
    it('fora de um contexto', async () => {
      await expect(patients.find()).rejects.toBeInstanceOf(MissingRequestContextError);
      expect(() => patients.create({ name: 'x' })).toThrow(MissingRequestContextError);
    });

    it('contexto de cliente (sem clínica) não usa repositórios de clínica', async () => {
      const clientCtx = { userId: w.client.id, role: w.client.role, companyId: null, patientIds: [w.patientA1.id] };
      await expect(as(clientCtx, () => patients.find())).rejects.toBeInstanceOf(MissingRequestContextError);
    });
  });

  describe('o banco impede relações entre clínicas (chaves estrangeiras compostas)', () => {
    it('relatório de A com paciente de B', async () => {
      const code = await mysqlError(as(w.ctxA, () => reports.save(newReport({ patientId: w.patientB1.id }))));
      expect(code).toBe('ER_NO_REFERENCED_ROW_2');
    });

    it('relatório de A assinado por dentista de B', async () => {
      const code = await mysqlError(as(w.ctxA, () => reports.save(newReport({ dentistId: w.dentistB.id }))));
      expect(code).toBe('ER_NO_REFERENCED_ROW_2');
    });

    it('relatório em procedimento de OUTRO paciente da mesma clínica', async () => {
      await as(w.ctxA, async () => {
        const procedureOfA2 = await procedures.save(newProcedure({ patientId: w.patientA2.id }));
        const code = await mysqlError(reports.save(newReport({ patientId: w.patientA1.id, procedureId: procedureOfA2.id })));
        expect(code).toBe('ER_NO_REFERENCED_ROW_2');
        // Mesmo paciente: aceito.
        const ok = await reports.save(newReport({ patientId: w.patientA2.id, procedureId: procedureOfA2.id }));
        expect(ok.procedureId).toBe(procedureOfA2.id);
      });
    });

    it('relatório de A em procedimento de B', async () => {
      const procedureOfB = await as(w.ctxB, () =>
        procedures.save(newProcedure({ patientId: w.patientB1.id, dentistId: w.dentistB.id })),
      );
      const code = await mysqlError(as(w.ctxA, () => reports.save(newReport({ procedureId: procedureOfB.id }))));
      expect(code).toBe('ER_NO_REFERENCED_ROW_2');
    });

    it('procedimento de A para paciente de B', async () => {
      const code = await mysqlError(as(w.ctxA, () => procedures.save(newProcedure({ patientId: w.patientB1.id }))));
      expect(code).toBe('ER_NO_REFERENCED_ROW_2');
    });

    it('anamnese de A para paciente de B', async () => {
      const code = await mysqlError(
        as(w.ctxA, () =>
          anamneses.save(
            anamneses.create({
              patientId: w.patientB1.id,
              chiefComplaint: 'Dor',
              medicalTreatment: false,
              conditions: [],
              usesMedications: false,
              hasAllergies: false,
              pregnancy: Pregnancy.NotApplicable,
              smoking: Smoking.No,
              symptoms: [],
            }),
          ),
        ),
      );
      expect(code).toBe('ER_NO_REFERENCED_ROW_2');
    });

    it('vínculo de conta de cliente com paciente de outra clínica', async () => {
      const patientB2 = await as(w.ctxB, () =>
        patients.save(patients.create({ name: 'Sem Conta', email: 's@p.test', cpf: '55555555555' })),
      );
      const code = await mysqlError(
        as(w.ctxA, () => accounts.save(accounts.create({ userId: w.client.id, patientId: patientB2.id }))),
      );
      expect(code).toBe('ER_NO_REFERENCED_ROW_2');
    });

    it('vínculo já existente em outra clínica não pode ser regravado', async () => {
      await expect(
        as(w.ctxA, () => accounts.save(accounts.create({ userId: w.client.id, patientId: w.patientB1.id }))),
      ).rejects.toBeInstanceOf(TenantViolationError);
    });

    it('dentes: só FDI válido e só em relatório da própria clínica', async () => {
      const reportOfB = await as(w.ctxB, () =>
        reports.save(newReport({ patientId: w.patientB1.id, dentistId: w.dentistB.id })),
      );
      await as(w.ctxA, async () => {
        const report = await reports.save(newReport({}));
        await teeth.replace(report.id, ['11', '48', '11']);
        expect((await teeth.find({ where: { reportId: report.id } })).map((t) => t.tooth).sort()).toEqual(['11', '48']);
        expect(await mysqlError(teeth.replace(report.id, ['19']))).toBe('ER_CHECK_CONSTRAINT_VIOLATED');
        expect(await mysqlError(teeth.save(teeth.create({ reportId: reportOfB.id, tooth: '11' })))).toBe(
          'ER_NO_REFERENCED_ROW_2',
        );
      });
    });

    it('contrato padrão: só para dentista da clínica e um por dentista', async () => {
      const template = (dentistId: string, key: string) =>
        templates.create({ dentistId, fileName: 'c.pdf', mimeType: 'application/pdf', sizeBytes: 100, storageKey: key });
      await as(w.ctxA, async () => {
        expect(await mysqlError(templates.save(template(w.dentistB.id, 'k1')))).toBe('ER_NO_REFERENCED_ROW_2');
        await templates.save(template(w.dentistA.id, 'k2'));
        expect(await mysqlError(templates.save(template(w.dentistA.id, 'k3')))).toBe('ER_DUP_ENTRY');
      });
    });

    it('CPF único dentro da clínica (o mesmo CPF em outra clínica é permitido)', async () => {
      expect(w.patientA1.cpf).toBe(w.patientB1.cpf);
      const code = await mysqlError(
        as(w.ctxA, () => patients.save(patients.create({ name: 'Dup', email: 'd@p.test', cpf: w.patientA1.cpf }))),
      );
      expect(code).toBe('ER_DUP_ENTRY');
    });

    it('procedimento concluído exige data de conclusão (e em andamento não pode ter)', async () => {
      await as(w.ctxA, async () => {
        const p = await procedures.save(newProcedure({}));
        expect(await mysqlError(procedures.updateById(p.id, { status: ProcedureStatus.Completed }))).toBe(
          'ER_CHECK_CONSTRAINT_VIOLATED',
        );
        expect(await procedures.updateById(p.id, { status: ProcedureStatus.Completed, completedAt: new Date() })).toBe(1);
      });
    });
  });

  describe('concorrência', () => {
    it('requisições simultâneas de clínicas diferentes não misturam o contexto', async () => {
      const jobs = Array.from({ length: 40 }, (_, i) => {
        const ctx = i % 2 === 0 ? w.ctxA : w.ctxB;
        const expected = i % 2 === 0 ? w.companyA.id : w.companyB.id;
        return as(ctx, async () => {
          await sleep(Math.floor(Math.random() * 15));
          const [list, again] = await Promise.all([patients.find(), (async () => {
            await sleep(Math.floor(Math.random() * 15));
            return RequestContextStore.requireCompanyId();
          })()]);
          return { expected, companies: [...new Set(list.map((p) => p.companyId))], again };
        });
      });
      for (const r of await Promise.all(jobs)) {
        expect(r.companies).toEqual([r.expected]);
        expect(r.again).toBe(r.expected);
      }
    });
  });

  describe('resolução do contexto (a partir do usuário, sempre no banco)', () => {
    let resolver: TenantContextResolver;
    beforeAll(() => {
      resolver = app.get(TenantContextResolver);
    });

    it('dentista ativo recebe a clínica do seu vínculo', async () => {
      await expect(resolver.resolve(w.dentistA.id)).resolves.toEqual({
        userId: w.dentistA.id,
        role: 'dentist',
        companyId: w.companyA.id,
        patientIds: [],
      });
      await expect(resolver.resolve(w.dentistA.id, w.companyA.id)).resolves.toMatchObject({ companyId: w.companyA.id });
    });

    it.each([
      ['clínica sem vínculo pedida pelo token', (x: World) => [x.dentistA.id, x.companyB.id]],
      ['usuário desativado', (x: World) => [x.inactiveDentistA.id]],
      ['usuário inexistente', () => ['00000000-0000-4000-8000-000000000000']],
      ['dentista sem nenhuma clínica', (x: World) => [x.orphanDentist.id]],
    ])('recusa com 401: %s', async (_label, args) => {
      const [userId, companyId] = args(w);
      await expect(resolver.resolve(userId, companyId)).rejects.toMatchObject({ code: 'SESSION_INVALID', status: 401 });
    });

    it('clínica desativada corta o acesso da equipe', async () => {
      await db.getRepository(Company).update({ id: w.companyA.id }, { status: CompanyStatus.Inactive });
      await expect(resolver.resolve(w.dentistA.id)).rejects.toMatchObject({ code: 'SESSION_INVALID' });
    });

    it('cliente: sem clínica, com os cadastros de paciente da conta (de várias clínicas)', async () => {
      const ctx = await resolver.resolve(w.client.id);
      expect(ctx.companyId).toBeNull();
      expect([...ctx.patientIds].sort()).toEqual([w.patientA1.id, w.patientB1.id].sort());
    });
  });

  describe('auditoria', () => {
    it('grava usuário e clínica do contexto, sem conteúdo', async () => {
      const audit = app.get(AuditService);
      await as(w.ctxA, () => audit.record({ action: 'patient.read', entityType: 'patient', entityId: w.patientA1.id }));
      const [log] = await db.getRepository(AuditLog).find();
      expect(log).toMatchObject({
        action: 'patient.read',
        entityType: 'patient',
        entityId: w.patientA1.id,
        userId: w.dentistA.id,
        companyId: w.companyA.id,
      });
    });
  });
});
