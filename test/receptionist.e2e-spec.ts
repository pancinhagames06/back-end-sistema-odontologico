import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { PatientAccount } from '../src/modules/patients/entities/patient-account.entity';
import { Patient } from '../src/modules/patients/entities/patient.entity';
import { Report } from '../src/modules/reports/entities/report.entity';
import { User, UserRole } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';
const newPatient = () => ({
  name: 'Paula Recepção',
  email: 'Paula@Email.TEST',
  password: PASSWORD,
  cpf: '444.444.444-44',
  phone: '(11) 95555-0000',
  birthDate: '1992-07-01',
});

describe('Recepcionista (D21)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  let admin: string;
  let reception: string;
  let receptionistId: string;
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
    const res = await http()
      .post('/api/v1/users')
      .set(auth(admin))
      .send({ role: 'receptionist', name: 'Recepção A', email: 'Recepcao@Clinica.TEST', password: PASSWORD })
      .expect(201);
    receptionistId = res.body.user.id as string;
    reception = await login('recepcao@clinica.test');
  });

  async function login(email: string): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return res.body.accessToken as string;
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('o admin cria a recepcionista na clínica dele; login devolve o cargo e a clínica', async () => {
    const detail = await http().get(`/api/v1/users/${receptionistId}`).set(auth(admin)).expect(200);
    expect(detail.body).toMatchObject({ role: 'receptionist', status: 'active', dentist: null, client: null });
    const res = await http().post('/api/v1/auth/login').send({ email: 'recepcao@clinica.test', password: PASSWORD }).expect(200);
    expect(res.body.user).toMatchObject({ role: 'receptionist' });
    const listed = await http().get('/api/v1/users?role=receptionist').set(auth(admin)).expect(200);
    expect(listed.body.data.map((u: { id: string }) => u.id)).toEqual([receptionistId]);
  });

  it('CRO/especialidade não valem para recepcionista; o admin pode desativá-la (login e token antigo param)', async () => {
    await http().patch(`/api/v1/users/${receptionistId}`).set(auth(admin)).send({ cro: 'X' }).expect(400);
    await http().patch(`/api/v1/users/${receptionistId}/status`).set(auth(admin)).send({ status: 'inactive' }).expect(200);
    await http().post('/api/v1/auth/login').send({ email: 'recepcao@clinica.test', password: PASSWORD }).expect(403);
    await http().get('/api/v1/admin/patients').set(auth(reception)).expect(401); // o token antigo cai na hora
  });

  it('busca pacientes com os dados mínimos (D20)', async () => {
    const res = await http().get('/api/v1/admin/patients').set(auth(reception)).expect(200);
    expect(res.body.data.map((p: { name: string }) => p.name)).toEqual(['João Lima', 'Maria Souza']);
    expect(Object.keys(res.body.data[0]).sort()).toEqual(['cpfMasked', 'createdAt', 'hasAccess', 'id', 'name']);
  });

  it('cadastra paciente com acesso; o cargo é sempre cliente, mesmo se enviar outro', async () => {
    const res = await http()
      .post('/api/v1/admin/patients')
      .set(auth(reception))
      .send({ ...newPatient(), role: 'admin' })
      .expect(201);
    expect(res.body).toEqual({
      patient: { id: expect.any(String), name: 'Paula Recepção', cpfMasked: '***.444.444-**', hasAccess: true, createdAt: expect.any(String) },
      linkedExistingAccount: false,
    });
    const user = await db.getRepository(User).findOneByOrFail({ email: 'paula@email.test' });
    expect(user.role).toBe(UserRole.Client);
    const patient = await db.getRepository(Patient).findOneByOrFail({ id: res.body.patient.id as string });
    expect(patient).toMatchObject({ companyId: w.companyA.id, cpf: '44444444444', phone: '11955550000', birthDate: '1992-07-01' });
    // o paciente entra com a senha definida pela recepção
    await login('paula@email.test');
    const audit = await db.getRepository(AuditLog).findOneByOrFail({ action: 'user.create', entityId: user.id });
    expect(audit.userId).toBe(receptionistId);
  });

  it('cadastro valida como o do cliente (CPF, e-mail e CPF repetidos)', async () => {
    const res = await http().post('/api/v1/admin/patients').set(auth(reception)).send({ name: 'X' }).expect(400);
    expect(Object.keys(res.body.fields as object).sort()).toEqual(['cpf', 'email', 'password']);
    await http().post('/api/v1/admin/patients').set(auth(reception)).send({ ...newPatient(), cpf: '11111111111' }).expect(409);
    await http().post('/api/v1/admin/patients').set(auth(reception)).send({ ...newPatient(), email: w.dentistA.email }).expect(409);
    await http().post('/api/v1/admin/patients').set(auth(reception)).send({ ...newPatient(), cro: 'X' }).expect(400);
  });

  it('CPF com conta em outra clínica: liga a conta (D18) e a senha não muda; acesso para paciente já cadastrado', async () => {
    // Paciente com conta só na clínica B.
    const hash = await app.get(PasswordHasher).hash('senhaDaPaula1');
    const user = await db.getRepository(User).save(
      db.getRepository(User).create({ name: 'Paula', email: 'paula@email.test', passwordHash: hash, role: UserRole.Client }),
    );
    const pB = await db.getRepository(Patient).save(
      db.getRepository(Patient).create({ companyId: w.companyB.id, name: 'Paula', email: 'paula@email.test', cpf: '44444444444', phone: null, birthDate: null }),
    );
    await db.getRepository(PatientAccount).insert({ userId: user.id, patientId: pB.id, companyId: w.companyB.id });

    const res = await http().post('/api/v1/admin/patients').set(auth(reception)).send(newPatient()).expect(201);
    expect(res.body.linkedExistingAccount).toBe(true);
    await http().post('/api/v1/auth/login').send({ email: 'paula@email.test', password: 'senhaDaPaula1' }).expect(200);

    const access = await http()
      .post(`/api/v1/admin/patients/${w.patientA2.id}/access`)
      .set(auth(reception))
      .send({ password: PASSWORD })
      .expect(201);
    expect(access.body.patient).toMatchObject({ id: w.patientA2.id, hasAccess: true });
  });

  it('vê os metadados dos relatórios da clínica', async () => {
    const repo = db.getRepository(Report);
    await repo.save(repo.create({
      companyId: w.companyA.id, patientId: w.patientA1.id, dentistId: w.dentistA.id, title: 'R1', category: 'Atendimento',
      assessment: 'CONTEUDO-SECRETO', sharedWithPatient: true, contractSignedAt: new Date(),
    }));
    const res = await http().get('/api/v1/admin/reports').set(auth(reception)).expect(200);
    expect(res.body.data).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toContain('CONTEUDO-SECRETO');
  });

  it('não gerencia equipe, não vê o painel nem dados clínicos', async () => {
    const forbidden: Array<[string, string]> = [
      ['get', '/api/v1/users'],
      ['post', '/api/v1/users'],
      ['get', '/api/v1/admin/dashboard'],
      ['get', '/api/v1/patients'],
      ['get', `/api/v1/patients/${w.patientA1.id}/anamnesis`],
      ['get', '/api/v1/procedures'],
      ['get', '/api/v1/reports'],
      ['get', '/api/v1/me/contract-template'],
      ['get', '/api/v1/portal/reports'],
      ['get', '/api/v1/me/personal-data'],
    ];
    for (const [method, url] of forbidden) {
      const res = await (method === 'get' ? http().get(url) : http().post(url).send({})).set(auth(reception));
      expect([url, res.status]).toEqual([url, 403]);
    }
  });

  it('dentista e cliente não usam as rotas da recepção', async () => {
    for (const email of [w.dentistA.email, w.client.email]) {
      const token = await login(email);
      await http().get('/api/v1/admin/patients').set(auth(token)).expect(403);
      await http().post('/api/v1/admin/patients').set(auth(token)).send(newPatient()).expect(403);
    }
  });

  it('o admin também cadastra pelo POST /admin/patients; o painel conta recepcionistas', async () => {
    await http().post('/api/v1/admin/patients').set(auth(admin)).send(newPatient()).expect(201);
    const dash = await http().get('/api/v1/admin/dashboard').set(auth(admin)).expect(200);
    expect(dash.body.accounts.receptionists).toEqual({ active: 1, inactive: 0 });
    expect(dash.body.accounts.active).toBe(6);
  });
});
