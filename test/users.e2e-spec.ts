import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { PatientAccount } from '../src/modules/patients/entities/patient-account.entity';
import { Patient } from '../src/modules/patients/entities/patient.entity';
import { DentistProfile } from '../src/modules/users/entities/dentist-profile.entity';
import { UserCompany } from '../src/modules/users/entities/user-company.entity';
import { User, UserRole, UserStatus } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';

describe('Usuários (administração da clínica)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  let adminB: User;
  let tokenA: string;
  let tokenB: string;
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
    adminB = await db.getRepository(User).save(
      db.getRepository(User).create({ name: 'Admin B', email: 'admin.b@teste.test', passwordHash: 'x', role: UserRole.Admin }),
    );
    await db.getRepository(UserCompany).insert({ userId: adminB.id, companyId: w.companyB.id });
    const hash = await app.get(PasswordHasher).hash(PASSWORD);
    await db.createQueryBuilder().update(User).set({ passwordHash: hash }).where('id IS NOT NULL').execute();
    tokenA = await login(w.adminA.email);
    tokenB = await login(adminB.email);
  });

  async function login(email: string, password = PASSWORD): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ email, password }).expect(200);
    return res.body.accessToken as string;
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const list = (query = '', token = tokenA) => http().get(`/api/v1/users${query}`).set(auth(token));
  const create = (body: object, token = tokenA) => http().post('/api/v1/users').set(auth(token)).send(body);
  const patch = (id: string, body: object, token = tokenA) => http().patch(`/api/v1/users/${id}`).set(auth(token)).send(body);
  const setStatus = (id: string, status: string, token = tokenA) =>
    http().patch(`/api/v1/users/${id}/status`).set(auth(token)).send({ status });
  const newDentist = { role: 'dentist', name: 'Dra. Nova', email: 'nova@teste.test', password: PASSWORD, cro: 'CRO-SP 1', specialty: 'Ortodontia' };
  const newClient = { role: 'client', name: 'Ana Paciente', email: 'ana@teste.test', password: PASSWORD, cpf: '444.444.444-44', phone: '(11) 98888-7777' };

  describe('acesso', () => {
    it('sem token: 401; dentista e cliente: 403', async () => {
      await http().get('/api/v1/users').expect(401);
      expect((await list('', await login(w.dentistA.email)).expect(403)).body.code).toBe('FORBIDDEN_ROLE');
      await list('', await login(w.client.email)).expect(403);
      await create(newDentist, await login(w.dentistA.email)).expect(403);
    });
  });

  describe('listagem', () => {
    it('só a equipe da clínica e os clientes com cadastro nela, em ordem de nome', async () => {
      const res = await list().expect(200);
      expect(res.body.data.map((u: User) => u.name)).toEqual(['Admin A', 'Cliente X', 'Dentista A', 'Dentista A2', 'Dentista Inativo']);
      expect(res.body.meta).toEqual({ page: 1, pageSize: 20, total: 5, totalPages: 1 });
      expect(Object.keys(res.body.data[0]).sort()).toEqual(['createdAt', 'email', 'id', 'name', 'role', 'status']);

      const resB = await list('', tokenB).expect(200);
      expect(resB.body.data.map((u: User) => u.name)).toEqual(['Admin B', 'Cliente X', 'Dentista B']);
    });

    it('filtros: busca sem acento/maiúscula, cargo, status, curinga do LIKE tratado como texto', async () => {
      expect((await list('?q=DENTISTA').expect(200)).body.meta.total).toBe(3);
      expect((await list('?q=inativo@').expect(200)).body.data[0].name).toBe('Dentista Inativo');
      expect((await list('?q=%25').expect(200)).body.meta.total).toBe(0);
      expect((await list('?q=_').expect(200)).body.meta.total).toBe(0);
      expect((await list('?role=client').expect(200)).body.data.map((u: User) => u.name)).toEqual(['Cliente X']);
      expect((await list('?status=inactive').expect(200)).body.data.map((u: User) => u.name)).toEqual(['Dentista Inativo']);

      await db.getRepository(User).update({ id: w.dentistA2.id }, { name: 'João Árvore' });
      expect((await list('?q=joao arvore').expect(200)).body.meta.total).toBe(1);
    });

    it('paginação e validação da query', async () => {
      const page2 = await list('?pageSize=2&page=2').expect(200);
      expect(page2.body.data.map((u: User) => u.name)).toEqual(['Dentista A', 'Dentista A2']);
      expect(page2.body.meta).toEqual({ page: 2, pageSize: 2, total: 5, totalPages: 3 });
      const bad = await list('?pageSize=101&role=root&page=0').expect(400);
      expect(Object.keys(bad.body.fields).sort()).toEqual(['page', 'pageSize', 'role']);
      expect((await list('?companyId=x').expect(400)).body.fields.companyId).toBe('Campo não permitido.');
    });
  });

  describe('detalhe', () => {
    it('usuário de outra clínica, inexistente ou id inválido: 404', async () => {
      await http().get(`/api/v1/users/${w.dentistB.id}`).set(auth(tokenA)).expect(404);
      await http().get(`/api/v1/users/${w.orphanDentist.id}`).set(auth(tokenA)).expect(404);
      await http().get('/api/v1/users/abc').set(auth(tokenA)).expect(404);
    });

    it('cliente: CPF do cadastro DESTA clínica e aviso de conta compartilhada; nada de senha', async () => {
      const res = await http().get(`/api/v1/users/${w.client.id}`).set(auth(tokenA)).expect(200);
      expect(res.body.client).toEqual({ patientId: w.patientA1.id, cpf: '11111111111', phone: null, accountShared: true });
      expect(res.body.dentist).toBeNull();
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
    });
  });

  describe('criação', () => {
    it('dentista: vínculo com a clínica do admin, perfil, login funciona, auditado', async () => {
      const res = await create(newDentist).expect(201);
      expect(res.body.linkedExistingAccount).toBe(false);
      expect(res.body.user).toMatchObject({ name: 'Dra. Nova', email: 'nova@teste.test', role: 'dentist', status: 'active', dentist: { cro: 'CRO-SP 1', specialty: 'Ortodontia' }, client: null });
      const id = res.body.user.id as string;
      expect(await db.getRepository(UserCompany).findBy({ userId: id })).toEqual([expect.objectContaining({ companyId: w.companyA.id })]);
      expect(await db.getRepository(DentistProfile).findOneBy({ userId: id })).toMatchObject({ companyId: w.companyA.id });
      const me = await http().get('/api/v1/auth/me').set(auth(await login('nova@teste.test'))).expect(200);
      expect(me.body.company.id).toBe(w.companyA.id);
      expect(await db.getRepository(AuditLog).count({ where: { action: 'user.create', entityId: id, userId: w.adminA.id, companyId: w.companyA.id } })).toBe(1);
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash|senhaForte/i);
    });

    it('administrador: entra na mesma clínica', async () => {
      const res = await create({ role: 'admin', name: 'Admin Dois', email: 'admin2@teste.test', password: PASSWORD }).expect(201);
      expect(res.body.user).toMatchObject({ role: 'admin', dentist: null, client: null });
      await list('', await login('admin2@teste.test')).expect(200);
    });

    it('validação: campos do cargo, senha, cargo; company_id no corpo é recusado', async () => {
      const dentist = await create({ ...newDentist, cro: ' ', specialty: undefined }).expect(400);
      expect(Object.keys(dentist.body.fields).sort()).toEqual(['cro', 'specialty']);
      const client = await create({ ...newClient, cpf: '123', phone: '12' }).expect(400);
      expect(Object.keys(client.body.fields).sort()).toEqual(['cpf', 'phone']);
      const base = await create({ role: 'root', name: '', email: 'x', password: 'curta' }).expect(400);
      expect(Object.keys(base.body.fields).sort()).toEqual(['email', 'name', 'password', 'role']);
      const forged = await create({ ...newDentist, companyId: w.companyB.id }).expect(400);
      expect(forged.body.fields.companyId).toBe('Campo não permitido.');
    });

    it('e-mail já usado em qualquer clínica: 409 USER_EMAIL_TAKEN', async () => {
      const res = await create({ ...newDentist, email: ` ${w.dentistB.email.toUpperCase()} ` }).expect(409);
      expect(res.body).toMatchObject({ code: 'USER_EMAIL_TAKEN', fields: { email: 'Este e-mail já está cadastrado.' } });
    });

    it('cliente com CPF novo: cria a conta e o cadastro do paciente nesta clínica', async () => {
      const res = await create(newClient).expect(201);
      const patient = await db.getRepository(Patient).findOneByOrFail({ id: res.body.user.client.patientId });
      expect(patient).toMatchObject({ companyId: w.companyA.id, name: 'Ana Paciente', cpf: '44444444444', phone: '11988887777', createdBy: w.adminA.id });
      expect(res.body.user.client).toMatchObject({ cpf: '44444444444', accountShared: false });
      const me = await http().get('/api/v1/auth/me').set(auth(await login('ana@teste.test'))).expect(200);
      expect(me.body).toMatchObject({ role: 'client', company: null });
    });

    it('cliente com CPF de paciente já cadastrado pelo dentista: liga a conta ao cadastro existente (D3)', async () => {
      const before = await db.getRepository(Patient).count();
      const res = await create({ ...newClient, cpf: '22222222222', name: 'Outro Nome' }).expect(201);
      expect(res.body.user.client.patientId).toBe(w.patientA2.id);
      expect(await db.getRepository(Patient).count()).toBe(before);
      expect((await db.getRepository(Patient).findOneByOrFail({ id: w.patientA2.id })).name).toBe('João Lima'); // cadastro intacto
    });

    it('paciente que já tem conta: 409 PATIENT_HAS_ACCOUNT', async () => {
      const res = await create({ ...newClient, cpf: '11111111111' }).expect(409);
      expect(res.body).toMatchObject({ code: 'PATIENT_HAS_ACCOUNT', fields: { cpf: 'Este paciente já tem uma conta de acesso.' } });
    });

    it('cliente já atendido em outra clínica: a conta existente é ligada; senha enviada é ignorada (D4)', async () => {
      await create(newClient).expect(201); // clínica A
      const res = await create({ ...newClient, name: 'Ana', password: 'outraSenha999' }, tokenB).expect(201);
      expect(res.body.linkedExistingAccount).toBe(true);
      expect(res.body.user.client.accountShared).toBe(true);
      expect(await db.getRepository(PatientAccount).countBy({ userId: res.body.user.id })).toBe(2);
      await login('ana@teste.test'); // senha original continua
      await http().post('/api/v1/auth/login').send({ email: 'ana@teste.test', password: 'outraSenha999' }).expect(401);
      expect(await db.getRepository(AuditLog).count({ where: { action: 'user.link_account', companyId: w.companyB.id } })).toBe(1);
    });

    it('e-mail de cliente de outra clínica com CPF diferente, ou de alguém da equipe: 409 sem detalhes', async () => {
      await create(newClient).expect(201);
      expect((await create({ ...newClient, cpf: '55555555555' }, tokenB).expect(409)).body.code).toBe('USER_EMAIL_TAKEN');
      expect((await create({ ...newClient, email: w.dentistA.email, cpf: '55555555555' }, tokenB).expect(409)).body.code).toBe('USER_EMAIL_TAKEN');
      expect(await db.getRepository(Patient).countBy({ cpf: '55555555555' })).toBe(0); // transação desfeita
    });

    it('e-mail duplicado em criações simultâneas: um 201 e o resto 409', async () => {
      const results = await Promise.all(Array.from({ length: 5 }, () => create(newDentist)));
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    });
  });

  describe('edição', () => {
    it('dentista: só os campos enviados mudam; auditado', async () => {
      const { body } = await create(newDentist).expect(201);
      const res = await patch(body.user.id, { specialty: 'Endodontia', name: 'Dra. Nova Silva' }).expect(200);
      expect(res.body).toMatchObject({ name: 'Dra. Nova Silva', email: 'nova@teste.test', dentist: { cro: 'CRO-SP 1', specialty: 'Endodontia' } });
      expect(await db.getRepository(AuditLog).count({ where: { action: 'user.update', entityId: body.user.id } })).toBe(1);
    });

    it('campo de outro cargo: 400; e-mail em uso: 409; cargo não muda', async () => {
      const res = await patch(w.dentistA.id, { cpf: '12345678901', phone: '11999998888' }).expect(400);
      expect(res.body.fields).toEqual({ cpf: 'Campo não se aplica a este cargo.', phone: 'Campo não se aplica a este cargo.' });
      expect((await patch(w.adminA.id, { cro: 'x' }).expect(400)).body.fields.cro).toBeDefined();
      expect((await patch(w.dentistA.id, { email: w.dentistB.email }).expect(409)).body.code).toBe('USER_EMAIL_TAKEN');
      expect((await patch(w.dentistA.id, { role: 'admin' }).expect(400)).body.fields.role).toBe('Campo não permitido.');
    });

    it('cliente só desta clínica: nome/e-mail mudam na conta e no cadastro; telefone vazio apaga', async () => {
      const { body } = await create(newClient).expect(201);
      const res = await patch(body.user.id, { name: 'Ana Maria', email: 'ana.maria@teste.test', phone: '' }).expect(200);
      expect(res.body).toMatchObject({ name: 'Ana Maria', email: 'ana.maria@teste.test', client: { phone: null } });
      expect(await db.getRepository(Patient).findOneByOrFail({ id: body.user.client.patientId })).toMatchObject({ name: 'Ana Maria', email: 'ana.maria@teste.test', phone: null });
      await login('ana.maria@teste.test');
    });

    it('cliente: CPF de outro paciente da clínica: 409 PATIENT_CPF_TAKEN', async () => {
      const { body } = await create(newClient).expect(201);
      expect((await patch(body.user.id, { cpf: '22222222222' }).expect(409)).body.code).toBe('PATIENT_CPF_TAKEN');
    });

    it('conta compartilhada com outra clínica: nome/e-mail bloqueados (409), telefone do cadastro desta clínica muda', async () => {
      expect((await patch(w.client.id, { name: 'Trocado' }).expect(409)).body.code).toBe('CLIENT_ACCOUNT_SHARED');
      await patch(w.client.id, { phone: '11977776666' }).expect(200);
      expect((await db.getRepository(Patient).findOneByOrFail({ id: w.patientA1.id })).phone).toBe('11977776666');
      expect((await db.getRepository(Patient).findOneByOrFail({ id: w.patientB1.id })).phone).toBeNull(); // outra clínica intacta
      expect((await db.getRepository(User).findOneByOrFail({ id: w.client.id })).name).toBe('Cliente X');
    });

    it('usuário de outra clínica: 404 e nada muda', async () => {
      await patch(w.dentistB.id, { name: 'Invadido' }).expect(404);
      await patch(w.dentistA.id, { name: 'Invadido' }, tokenB).expect(404);
      expect((await db.getRepository(User).findOneByOrFail({ id: w.dentistB.id })).name).toBe('Dentista B');
    });
  });

  describe('desativar e reativar', () => {
    it('desativar corta o acesso na hora (access e refresh); reativar devolve; auditado', async () => {
      const loginRes = await http().post('/api/v1/auth/login').send({ email: w.dentistA.email, password: PASSWORD }).expect(200);
      const cookie = (loginRes.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('odonto_refresh='))!.split(';')[0];

      const res = await setStatus(w.dentistA.id, 'inactive').expect(200);
      expect(res.body.status).toBe('inactive');
      expect((await http().get('/api/v1/auth/me').set(auth(loginRes.body.accessToken)).expect(401)).body.code).toBe('SESSION_INVALID');
      await http().post('/api/v1/auth/refresh').set('Cookie', cookie).expect(401);
      expect((await http().post('/api/v1/auth/login').send({ email: w.dentistA.email, password: PASSWORD }).expect(403)).body.code).toBe('ACCOUNT_INACTIVE');

      await setStatus(w.dentistA.id, 'active').expect(200);
      await login(w.dentistA.email);
      const actions = (await db.getRepository(AuditLog).find({ where: { entityId: w.dentistA.id } })).map((l) => l.action).filter((a) => a.startsWith('user.'));
      expect(actions.sort()).toEqual(['user.activate', 'user.deactivate']);
    });

    it('o admin não desativa a si mesmo; repetir o status atual não muda nada', async () => {
      expect((await setStatus(w.adminA.id, 'inactive').expect(409)).body).toMatchObject({ code: 'CANNOT_DEACTIVATE_SELF', message: 'Você não pode desativar a própria conta.' });
      await setStatus(w.inactiveDentistA.id, 'inactive').expect(200);
      expect(await db.getRepository(AuditLog).count({ where: { entityId: w.inactiveDentistA.id } })).toBe(0);
    });

    it('cliente com conta compartilhada: 409; usuário de outra clínica: 404; status inválido: 400', async () => {
      expect((await setStatus(w.client.id, 'inactive').expect(409)).body.code).toBe('CLIENT_ACCOUNT_SHARED');
      await setStatus(w.dentistB.id, 'inactive').expect(404);
      expect((await db.getRepository(User).findOneByOrFail({ id: w.dentistB.id })).status).toBe(UserStatus.Active);
      await setStatus(w.dentistA.id, 'deleted').expect(400);
    });
  });
});
