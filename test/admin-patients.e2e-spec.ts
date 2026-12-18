import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { PatientAccount } from '../src/modules/patients/entities/patient-account.entity';
import { Patient } from '../src/modules/patients/entities/patient.entity';
import { maskCpf } from '../src/modules/users/admin-patients.service';
import { User } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';

describe('Pacientes vistos pela recepção/admin (D20)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  let adminA: string;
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
    adminA = await login(w.adminA.email);
  });

  async function login(email: string, password = PASSWORD): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ email, password }).expect(200);
    return res.body.accessToken as string;
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const list = (query = '', token = adminA) => http().get(`/api/v1/admin/patients${query}`).set(auth(token));
  const createAccess = (id: string, body: object, token = adminA) =>
    http().post(`/api/v1/admin/patients/${id}/access`).set(auth(token)).send(body);

  it('CPF mascarado mostra só os dígitos do meio', () => {
    expect(maskCpf('12345678909')).toBe('***.456.789-**');
    expect(maskCpf('123')).toBe('***');
  });

  it('só admin: dentista e cliente 403, sem token 401', async () => {
    await http().get('/api/v1/admin/patients').expect(401);
    await list('', await login(w.dentistA.email)).expect(403);
    await list('', await login(w.client.email)).expect(403);
    await createAccess(w.patientA2.id, { password: PASSWORD }, await login(w.dentistA.email)).expect(403);
  });

  it('lista só os pacientes da clínica, com o mínimo: nome, CPF mascarado e acesso', async () => {
    const res = await list().expect(200);
    expect(res.body.data).toEqual([
      { id: w.patientA2.id, name: 'João Lima', cpfMasked: '***.222.222-**', hasAccess: false, createdAt: expect.any(String) },
      { id: w.patientA1.id, name: 'Maria Souza', cpfMasked: '***.111.111-**', hasAccess: true, createdAt: expect.any(String) },
    ]);
    const raw = JSON.stringify(res.body);
    for (const leaked of ['11111111111', '22222222222', '@', 'phone', 'birthDate', 'anamnesis']) expect(raw).not.toContain(leaked);
  });

  it('busca por nome (sem acento) ou parte do CPF; filtro de acesso; paginação', async () => {
    const names = async (q: string) => ((await list(q).expect(200)).body.data as { name: string }[]).map((p) => p.name);
    expect(await names('?q=joao')).toEqual(['João Lima']);
    expect(await names('?q=222.222')).toEqual(['João Lima']);
    expect(await names('?q=999')).toEqual([]);
    expect(await names('?access=without')).toEqual(['João Lima']);
    expect(await names('?access=with')).toEqual(['Maria Souza']);
    expect(await names('?pageSize=1&page=2')).toEqual(['Maria Souza']);
    expect(Object.keys((await list('?access=sim&companyId=x').expect(400)).body.fields).sort()).toEqual(['access', 'companyId']);
  });

  it('paciente de outra clínica não aparece nem recebe acesso (404)', async () => {
    const res = await list().expect(200);
    expect(res.body.data.map((p: { id: string }) => p.id)).not.toContain(w.patientB1.id);
    await createAccess(w.patientB1.id, { password: PASSWORD }).expect(404);
  });

  it('criar acesso para paciente sem conta: usa os dados do cadastro; o paciente entra com a senha inicial', async () => {
    const res = await createAccess(w.patientA2.id, { password: PASSWORD }).expect(201);
    expect(res.body).toEqual({
      patient: { id: w.patientA2.id, name: 'João Lima', cpfMasked: '***.222.222-**', hasAccess: true, createdAt: expect.any(String) },
      linkedExistingAccount: false,
    });
    const link = await db.getRepository(PatientAccount).findOneByOrFail({ patientId: w.patientA2.id });
    const user = await db.getRepository(User).findOneByOrFail({ id: link.userId });
    expect(user).toMatchObject({ name: 'João Lima', email: w.patientA2.email, role: 'client' });
    const me = await http().get('/api/v1/me/personal-data').set(auth(await login(w.patientA2.email))).expect(200);
    expect(me.body).toMatchObject({ name: 'João Lima', cpf: '22222222222' });
    expect((await list('?access=without').expect(200)).body.data).toEqual([]);
  });

  it('paciente que já tem acesso: 409; senha fraca: 400', async () => {
    expect((await createAccess(w.patientA1.id, { password: PASSWORD }).expect(409)).body.code).toBe('PATIENT_HAS_ACCOUNT');
    expect((await createAccess(w.patientA2.id, { password: 'curta' }).expect(400)).body.fields.password).toBeDefined();
  });

  it('e-mail do cadastro já usado por outra conta: 409; com outro e-mail de acesso, funciona', async () => {
    await db.getRepository(Patient).update({ id: w.patientA2.id }, { email: w.dentistB.email });
    const taken = await createAccess(w.patientA2.id, { password: PASSWORD }).expect(409);
    expect(taken.body.code).toBe('USER_EMAIL_TAKEN');
    await createAccess(w.patientA2.id, { password: PASSWORD, email: ' Joao.Acesso@Teste.TEST ' }).expect(201);
    await login('joao.acesso@teste.test');
  });
});
