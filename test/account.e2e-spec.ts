import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { Patient } from '../src/modules/patients/entities/patient.entity';
import { User } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';

describe('Minha conta (/me): o próprio paciente altera os dados pessoais (D19)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  let clientToken: string;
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
    clientToken = await login(w.client.email);
  });

  async function login(email: string, password = PASSWORD): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ email, password }).expect(200);
    return res.body.accessToken as string;
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const getData = (token = clientToken) => http().get('/api/v1/me/personal-data').set(auth(token));
  const patchData = (body: object, token = clientToken) => http().patch('/api/v1/me/personal-data').set(auth(token)).send(body);
  const changeEmail = (body: object, token = clientToken) => http().patch('/api/v1/me/email').set(auth(token)).send(body);
  const patientRow = (id: string) => db.getRepository(Patient).findOneByOrFail({ id });

  describe('dados pessoais', () => {
    it('sem token: 401; dentista e admin: 403 (não são dados deles)', async () => {
      await http().get('/api/v1/me/personal-data').expect(401);
      for (const email of [w.dentistA.email, w.adminA.email]) {
        const token = await login(email);
        expect((await getData(token).expect(403)).body.code).toBe('FORBIDDEN_ROLE');
        await patchData({ name: 'x' }, token).expect(403);
      }
    });

    it('leitura: conta + cadastro mais recente; quantas clínicas o atendem', async () => {
      const res = await getData().expect(200);
      expect(res.body).toEqual({ name: 'Cliente X', email: w.client.email, cpf: '11111111111', phone: null, birthDate: null, clinics: 2 });
    });

    it('o paciente altera nome, telefone e nascimento: conta e cadastros das DUAS clínicas; auditado', async () => {
      const res = await patchData({ name: '  Maria Souza Lima ', phone: '(11) 98888-1234', birthDate: '1988-07-03' }).expect(200);
      expect(res.body).toMatchObject({ name: 'Maria Souza Lima', phone: '11988881234', birthDate: '1988-07-03', cpf: '11111111111' });
      expect((await db.getRepository(User).findOneByOrFail({ id: w.client.id })).name).toBe('Maria Souza Lima');
      for (const id of [w.patientA1.id, w.patientB1.id]) {
        expect(await patientRow(id)).toMatchObject({ name: 'Maria Souza Lima', phone: '11988881234', birthDate: '1988-07-03', cpf: '11111111111' });
      }
      // os dentistas das clínicas já veem os dados novos
      const seen = await http().get(`/api/v1/patients/${w.patientB1.id}`).set(auth(await login(w.dentistB.email))).expect(200);
      expect(seen.body.name).toBe('Maria Souza Lima');
      expect(await db.getRepository(AuditLog).count({ where: { action: 'account.personal_data_update', userId: w.client.id } })).toBe(1);
    });

    it('"" ou null apagam telefone e nascimento; sem mudança → 200 sem auditoria', async () => {
      await patchData({ phone: '11999990000', birthDate: '1990-01-01' }).expect(200);
      expect((await patchData({ phone: '', birthDate: null }).expect(200)).body).toMatchObject({ phone: null, birthDate: null });
      await patchData({}).expect(200);
      await patchData({ phone: null, birthDate: '' }).expect(200); // já estavam vazios
      expect(await db.getRepository(AuditLog).count({ where: { action: 'account.personal_data_update' } })).toBe(2);
    });

    it('CPF fixo e e-mail por outra rota: recusados aqui, nada muda', async () => {
      const res = await patchData({ cpf: '99999999999', email: 'outro@teste.test', name: 'Não muda' }).expect(400);
      expect(res.body.fields).toEqual({ cpf: 'Campo não permitido.', email: 'Campo não permitido.' });
      expect(await patientRow(w.patientA1.id)).toMatchObject({ cpf: '11111111111' });
      expect((await db.getRepository(User).findOneByOrFail({ id: w.client.id })).name).toBe('Cliente X');
    });

    it('validação; ids no corpo são recusados (sempre o usuário do token)', async () => {
      const res = await patchData({ name: ' ', phone: '12', birthDate: '2999-01-01' }).expect(400);
      expect(res.body.fields).toEqual({
        name: 'Informe o nome completo.',
        phone: 'Informe um telefone com DDD (10 ou 11 dígitos).',
        birthDate: 'Informe uma data de nascimento válida.',
      });
      const forged = await patchData({ userId: w.dentistA.id, patientId: w.patientA2.id, name: 'x' }).expect(400);
      expect(Object.keys(forged.body.fields).sort()).toEqual(['patientId', 'userId']);
    });

    it('outros pacientes não são tocados', async () => {
      await patchData({ name: 'Maria Souza Lima', phone: '11988881234' }).expect(200);
      expect(await patientRow(w.patientA2.id)).toMatchObject({ name: 'João Lima', phone: null });
    });
  });

  describe('troca de e-mail', () => {
    it('com a senha: novo e-mail entra no login e nos cadastros das clínicas; o antigo deixa de valer', async () => {
      const res = await changeEmail({ newEmail: ' Maria.Nova@Teste.TEST ', password: PASSWORD }).expect(200);
      expect(res.body).toEqual({ email: 'maria.nova@teste.test' });
      await login('maria.nova@teste.test');
      await http().post('/api/v1/auth/login').send({ email: w.client.email, password: PASSWORD }).expect(401);
      for (const id of [w.patientA1.id, w.patientB1.id]) expect((await patientRow(id)).email).toBe('maria.nova@teste.test');
      expect(await db.getRepository(AuditLog).count({ where: { action: 'account.email_change', userId: w.client.id } })).toBe(1);
      await http().get('/api/v1/auth/me').set(auth(clientToken)).expect(200); // a sessão continua
    });

    it('senha errada: 400 INVALID_PASSWORD (não 401); nada muda', async () => {
      const res = await changeEmail({ newEmail: 'maria.nova@teste.test', password: 'errada123' }).expect(400);
      expect(res.body).toMatchObject({ code: 'INVALID_PASSWORD', fields: { password: 'Senha incorreta.' } });
      expect((await db.getRepository(User).findOneByOrFail({ id: w.client.id })).email).toBe(w.client.email);
    });

    it('e-mail em uso: 409 no campo newEmail; mesmo e-mail atual: 400; validação', async () => {
      const taken = await changeEmail({ newEmail: w.dentistB.email, password: PASSWORD }).expect(409);
      expect(taken.body).toMatchObject({ code: 'USER_EMAIL_TAKEN', fields: { newEmail: 'Este e-mail já está em uso.' } });
      expect((await changeEmail({ newEmail: w.client.email.toUpperCase(), password: PASSWORD }).expect(400)).body.fields).toEqual({
        newEmail: 'Informe um e-mail diferente do atual.',
      });
      expect((await changeEmail({}).expect(400)).body.fields).toEqual({ newEmail: 'Informe o novo e-mail.', password: 'Informe a sua senha.' });
    });

    it('dentista também troca o próprio e-mail; nenhum cadastro de paciente é tocado', async () => {
      const token = await login(w.dentistA.email);
      await changeEmail({ newEmail: 'dentista.novo@teste.test', password: PASSWORD }, token).expect(200);
      await login('dentista.novo@teste.test');
      expect((await patientRow(w.patientA1.id)).email).not.toBe('dentista.novo@teste.test');
    });
  });
});
