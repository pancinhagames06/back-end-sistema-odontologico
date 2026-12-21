import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { PatientAccount } from '../src/modules/patients/entities/patient-account.entity';
import { ReportTooth } from '../src/modules/reports/entities/report-tooth.entity';
import { Report } from '../src/modules/reports/entities/report.entity';
import { DentistProfile } from '../src/modules/users/entities/dentist-profile.entity';
import { User } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';

describe('Portal do cliente (R12, ADR-0002)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  let client: string;
  const http = () => request(app.getHttpServer());
  const reports: Record<string, Report> = {};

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
    await db.getRepository(DentistProfile).save(
      db.getRepository(DentistProfile).create({ userId: w.dentistA.id, companyId: w.companyA.id, cro: 'CRO 1', specialty: 'Ortodontia' }),
    );
    // Cliente X tem cadastro na clínica A (patientA1) e na B (patientB1).
    const make = async (key: string, values: Partial<Report>, createdAt: string, teeth: string[] = []) => {
      const repo = db.getRepository(Report);
      const r = await repo.save(repo.create({
        category: 'Atendimento', assessment: `CONTEUDO-${key}`, observations: `OBS-${key}`, contractSignedAt: new Date(), sharedWithPatient: true, title: key, ...values,
      }));
      await repo.update({ id: r.id }, { createdAt: new Date(createdAt) });
      for (const tooth of teeth) await db.getRepository(ReportTooth).insert({ reportId: r.id, companyId: r.companyId, tooth });
      reports[key] = (await repo.findOneByOrFail({ id: r.id }));
    };
    await make('A-compartilhado', { companyId: w.companyA.id, patientId: w.patientA1.id, dentistId: w.dentistA.id }, '2026-03-10T12:00:00Z', ['26', '16']);
    await make('B-compartilhado', { companyId: w.companyB.id, patientId: w.patientB1.id, dentistId: w.dentistB.id }, '2026-05-20T12:00:00Z');
    await make('A-privado', { companyId: w.companyA.id, patientId: w.patientA1.id, dentistId: w.dentistA.id, sharedWithPatient: false }, '2026-06-01T12:00:00Z');
    await make('A2-outro-paciente', { companyId: w.companyA.id, patientId: w.patientA2.id, dentistId: w.dentistA.id }, '2026-06-02T12:00:00Z');
    client = await login(w.client.email);
  });

  async function login(email: string): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return res.body.accessToken as string;
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const list = (query = '', token = client) => http().get(`/api/v1/portal/reports${query}`).set(auth(token));
  const get = (id: string, token = client) => http().get(`/api/v1/portal/reports/${id}`).set(auth(token));
  const titles = async (query = '') => ((await list(query).expect(200)).body.data as { title: string }[]).map((r) => r.title);

  it('só cliente: dentista e admin 403; sem token 401', async () => {
    await http().get('/api/v1/portal/reports').expect(401);
    for (const email of [w.dentistA.email, w.adminA.email]) await list('', await login(email)).expect(403);
  });

  it('lista os compartilhados dos MEUS cadastros, das duas clínicas, mais recentes primeiro, sem o conteúdo', async () => {
    const res = await list().expect(200);
    expect(res.body.data.map((r: { title: string }) => r.title)).toEqual(['B-compartilhado', 'A-compartilhado']);
    expect(res.body.data[1]).toEqual({
      id: reports['A-compartilhado'].id,
      title: 'A-compartilhado',
      category: 'Atendimento',
      clinic: { id: w.companyA.id, name: expect.any(String) },
      dentist: { id: w.dentistA.id, name: 'Dentista A', specialty: 'Ortodontia' },
      procedure: null,
      teeth: ['16', '26'],
      createdAt: '2026-03-10T12:00:00.000Z',
      updatedAt: expect.any(String),
    });
    expect(res.body.data[0].clinic.id).toBe(w.companyB.id);
    const raw = JSON.stringify(res.body);
    for (const leaked of ['CONTEUDO', 'OBS-', 'A-privado', 'A2-outro-paciente']) expect(raw).not.toContain(leaked);
  });

  it('detalhe: o meu compartilhado traz o conteúdo e a leitura vai para a auditoria da clínica do relatório', async () => {
    const res = await get(reports['B-compartilhado'].id).expect(200);
    expect(res.body).toMatchObject({ title: 'B-compartilhado', assessment: 'CONTEUDO-B-compartilhado', observations: 'OBS-B-compartilhado' });
    const log = await db.getRepository(AuditLog).findOneByOrFail({ action: 'portal.report.read', entityId: reports['B-compartilhado'].id });
    expect(log).toMatchObject({ userId: w.client.id, companyId: w.companyB.id });
  });

  it('não compartilhado, de outro paciente e inexistente: a MESMA resposta 404 (R12)', async () => {
    const bodies: Record<string, unknown>[] = [];
    for (const id of [reports['A-privado'].id, reports['A2-outro-paciente'].id, '3c2b1a09-8f7e-4d6c-9b5a-4f3e2d1c0b0a']) {
      // path (o próprio id pedido) e timestamp mudam em toda resposta; o resto precisa ser idêntico
      const { path: _path, timestamp: _timestamp, ...body } = (await get(id).expect(404)).body as Record<string, unknown>;
      bodies.push(body);
    }
    expect(bodies[0]).toEqual({ statusCode: 404, code: 'NOT_FOUND', message: 'Relatório não encontrado.' });
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[2]).toEqual(bodies[0]);
    await get('abc').expect(404);
    expect(await db.getRepository(AuditLog).count({ where: { action: 'portal.report.read' } })).toBe(0);
  });

  it('compartilhar e deixar de compartilhar vale na hora', async () => {
    const dentist = await login(w.dentistA.email);
    await http().patch(`/api/v1/reports/${reports['A-privado'].id}`).set(auth(dentist)).send({ sharedWithPatient: true }).expect(200);
    expect(await titles()).toContain('A-privado');
    await http().patch(`/api/v1/reports/${reports['A-compartilhado'].id}`).set(auth(dentist)).send({ sharedWithPatient: false }).expect(200);
    expect(await titles()).not.toContain('A-compartilhado');
    await get(reports['A-compartilhado'].id).expect(404);
  });

  it('o alcance vem da conta a cada requisição: sem o vínculo, o cadastro deixa de aparecer', async () => {
    await db.getRepository(PatientAccount).delete({ userId: w.client.id, patientId: w.patientB1.id });
    expect(await titles()).toEqual(['A-compartilhado']);
    await get(reports['B-compartilhado'].id).expect(404);
    await db.getRepository(PatientAccount).delete({ userId: w.client.id });
    expect((await list().expect(200)).body).toEqual({ data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } });
    expect((await http().get('/api/v1/portal/dentists').set(auth(client)).expect(200)).body).toEqual({ data: [] });
  });

  it('filtros: dentista e período (calendário de São Paulo); ids de paciente/clínica na query são recusados', async () => {
    expect(await titles(`?dentistId=${w.dentistB.id}`)).toEqual(['B-compartilhado']);
    expect(await titles('?from=2026-04-01')).toEqual(['B-compartilhado']);
    expect(await titles('?to=2026-03-10')).toEqual(['A-compartilhado']);
    expect(await titles('?from=2026-03-11&to=2026-05-19')).toEqual([]);
    const bad = await list(`?patientId=${w.patientA2.id}&companyId=${w.companyA.id}&from=10/03/2026`).expect(400);
    expect(Object.keys(bad.body.fields).sort()).toEqual(['companyId', 'from', 'patientId']);
  });

  it('dentistas para o filtro: só os que compartilharam comigo, com a especialidade da clínica', async () => {
    const res = await http().get('/api/v1/portal/dentists').set(auth(client)).expect(200);
    expect(res.body.data).toEqual([
      { id: w.dentistA.id, name: 'Dentista A', specialty: 'Ortodontia' },
      { id: w.dentistB.id, name: 'Dentista B', specialty: null },
    ]);
  });
});

