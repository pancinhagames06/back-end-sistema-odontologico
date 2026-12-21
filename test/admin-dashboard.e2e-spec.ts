import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { Procedure, ProcedureStatus } from '../src/modules/procedures/entities/procedure.entity';
import { Report } from '../src/modules/reports/entities/report.entity';
import { User } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';
const anamnesis = () => ({
  chiefComplaint: '  Sensibilidade ao tomar bebidas geladas. ',
  medicalTreatment: { active: false, details: 'deve ser descartado' },
  conditions: ['hypertension'],
  otherConditions: '',
  medications: { uses: true, details: 'Losartana 50 mg' },
  allergies: { has: true, details: 'Penicilina' },
  pregnancy: 'no',
  smoking: 'former',
  surgeries: 'Apendicectomia em 2012.',
  lastDentalVisit: '6to12',
  brushing: '2',
  flossing: '',
  symptoms: ['sensitivity', 'bruxism'],
  notes: null,
});

describe('Painel do admin (Etapa 6.7)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  let admin: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, dataSource: db } = await createTestApp());
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await truncateAllTables(db);
    w = await seedWorld(db);
    const hash = await app.get(PasswordHasher).hash(PASSWORD);
    await db.createQueryBuilder().update(User).set({ passwordHash: hash }).where('id IS NOT NULL').execute();
    admin = await login(w.adminA.email);
  });

  async function login(email: string): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return res.body.accessToken as string;
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const dashboard = (token = admin) => http().get('/api/v1/admin/dashboard').set(auth(token));

  const addProcedure = (companyId: string, patientId: string, dentistId: string, status: ProcedureStatus) =>
    db.getRepository(Procedure).save(db.getRepository(Procedure).create({ companyId, patientId, dentistId, title: 'P', status, contractSignedAt: new Date(), completedAt: status === ProcedureStatus.Completed ? new Date() : null }));
  const addReport = (companyId: string, patientId: string, dentistId: string, shared: boolean, createdAt: Date) =>
    db
      .getRepository(Report)
      .save(db.getRepository(Report).create({
        companyId, patientId, dentistId, title: 'R', category: 'Atendimento', assessment: 'x', sharedWithPatient: shared, contractSignedAt: new Date(),
      }))
      .then((r) => db.getRepository(Report).update({ id: r.id }, { createdAt }));

  it('só admin: dentista e cliente 403; sem token 401', async () => {
    await http().get('/api/v1/admin/dashboard').expect(401);
    for (const email of [w.dentistA.email, w.client.email]) await dashboard(await login(email)).expect(403);
  });

  it('clínica vazia de atendimentos: contas por cargo/status e pacientes com/sem acesso', async () => {
    const res = await dashboard().expect(200);
    expect(res.body).toEqual({
      clinic: { id: w.companyA.id, tradeName: 'Clínica A', cnpjFormatted: '00.000.000/0001-91' },
      accounts: {
        admins: { active: 1, inactive: 0 },
        dentists: { active: 2, inactive: 1 },
        receptionists: { active: 0, inactive: 0 },
        clients: { active: 1, inactive: 0 },
        active: 4,
      },
      patients: { total: 2, withAccess: 1, withoutAccess: 1, withoutAnamnesis: 2 },
      procedures: { inProgress: 0, completed: 0 },
      reports: { total: 0, shared: 0, last30Days: 0 },
    });
  });

  it('conta só a própria clínica: procedimentos, relatórios (compartilhados, 30 dias) e anamnese', async () => {
    const { companyA: A, companyB: B } = w;
    await addProcedure(A.id, w.patientA1.id, w.dentistA.id, ProcedureStatus.InProgress);
    await addProcedure(A.id, w.patientA2.id, w.dentistA.id, ProcedureStatus.InProgress);
    await addProcedure(A.id, w.patientA1.id, w.dentistA2.id, ProcedureStatus.Completed);
    await addProcedure(B.id, w.patientB1.id, w.dentistB.id, ProcedureStatus.InProgress);
    await addReport(A.id, w.patientA1.id, w.dentistA.id, true, new Date());
    await addReport(A.id, w.patientA1.id, w.dentistA.id, false, new Date(Date.now() - 40 * 86_400_000));
    await addReport(B.id, w.patientB1.id, w.dentistB.id, true, new Date());
    await http()
      .put(`/api/v1/patients/${w.patientA1.id}/anamnesis`)
      .set(auth(await login(w.dentistA.email)))
      .send(anamnesis())
      .expect((r) => expect([200, 201]).toContain(r.status));

    const body = (await dashboard().expect(200)).body;
    expect(body.procedures).toEqual({ inProgress: 2, completed: 1 });
    expect(body.reports).toEqual({ total: 2, shared: 1, last30Days: 1 });
    expect(body.patients.withoutAnamnesis).toBe(1);
  });

  it('conta de cliente desativada passa para inativos', async () => {
    await db.getRepository(User).update({ id: w.client.id }, { status: 'inactive' as User['status'] });
    expect((await dashboard().expect(200)).body.accounts.clients).toEqual({ active: 0, inactive: 1 });
  });

  it('não devolve nenhum nome de paciente nem conteúdo clínico (R13)', async () => {
    await addReport(w.companyA.id, w.patientA1.id, w.dentistA.id, true, new Date());
    const text = JSON.stringify((await dashboard().expect(200)).body);
    for (const leak of ['Maria', 'João', '11111111111', w.patientA1.id, w.client.email]) expect(text).not.toContain(leak);
  });
});
