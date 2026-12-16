import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp, truncateAll } from './utils/test-app';

const URL = '/api/v1/companies';

function payload(overrides: { company?: Record<string, unknown>; admin?: Record<string, unknown> } = {}) {
  return {
    company: {
      legalName: 'Clínica Sorriso Central Ltda.',
      tradeName: 'Clínica Sorriso Central',
      cnpj: '00.000.000/0001-91',
      email: 'Contato@SorrisoCentral.test',
      phone: '(11) 3333-4444',
      ...overrides.company,
    },
    admin: { name: 'Camila Souza', email: 'Camila@SorrisoCentral.test', password: 'senhaForte123', ...overrides.admin },
  };
}

describe('POST /api/v1/companies (cadastro de clínica)', () => {
  let app: NestExpressApplication;
  let db: DataSource;

  beforeAll(async () => {
    ({ app, dataSource: db } = await createTestApp());
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await truncateAll(db);
  });

  const post = (body: unknown) => request(app.getHttpServer()).post(URL).send(body as object);
  const count = async (table: string) => Number((await db.query(`SELECT COUNT(*) AS n FROM \`${table}\``))[0].n);

  it('cria a clínica, o administrador e o vínculo; não devolve senha nem hash', async () => {
    const res = await post(payload()).expect(201);

    expect(res.body.company).toMatchObject({
      legalName: 'Clínica Sorriso Central Ltda.',
      tradeName: 'Clínica Sorriso Central',
      cnpj: '00000000000191',
      cnpjFormatted: '00.000.000/0001-91',
      email: 'contato@sorrisocentral.test',
      phone: '1133334444',
      status: 'active',
    });
    expect(res.body.admin).toEqual({
      id: expect.any(String),
      name: 'Camila Souza',
      email: 'camila@sorrisocentral.test',
      role: 'admin',
    });
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain('senhaForte123');
    expect(raw).not.toMatch(/password|hash/i);

    const [user] = await db.query('SELECT role, status, password_hash FROM users WHERE id = ?', [res.body.admin.id]);
    expect(user.role).toBe('admin');
    expect(user.status).toBe('active');
    expect(user.password_hash).toMatch(/^\$argon2id\$/);
    const links = await db.query('SELECT company_id FROM user_companies WHERE user_id = ?', [res.body.admin.id]);
    expect(links).toEqual([{ company_id: res.body.company.id }]);
  });

  it('aceita CNPJ alfanumérico em minúsculas e grava normalizado', async () => {
    const res = await post(payload({ company: { cnpj: '12.abc.345/01de-35' } })).expect(201);
    expect(res.body.company.cnpj).toBe('12ABC34501DE35');
    expect(res.body.company.cnpjFormatted).toBe('12.ABC.345/01DE-35');
  });

  it('telefone é opcional', async () => {
    const body = payload();
    delete (body.company as Record<string, unknown>).phone;
    const res = await post(body).expect(201);
    expect(res.body.company.phone).toBeNull();
  });

  it.each([
    ['00.000.000/0001-92', 'dígito verificador errado'],
    ['12.ABC.345/01DE-36', 'DV alfanumérico errado'],
    ['11.111.111/1111-11', 'sequência repetida'],
    ['1234', 'curto'],
  ])('recusa CNPJ inválido %s (%s)', async (cnpj) => {
    const res = await post(payload({ company: { cnpj } })).expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.fields['company.cnpj']).toMatch(/CNPJ inválido/);
    expect(await count('companies')).toBe(0);
  });

  it('recusa CNPJ já cadastrado, mesmo com outra máscara, sem criar o usuário', async () => {
    await post(payload()).expect(201);
    const res = await post(payload({ company: { cnpj: '00000000000191' }, admin: { email: 'outra@x.test' } })).expect(409);
    expect(res.body).toMatchObject({
      statusCode: 409,
      code: 'COMPANY_CNPJ_TAKEN',
      fields: { 'company.cnpj': expect.any(String) },
    });
    expect(await count('companies')).toBe(1);
    expect(await count('users')).toBe(1);
  });

  it('recusa e-mail de administrador em uso (sem diferenciar maiúsculas) e não deixa clínica órfã', async () => {
    await post(payload()).expect(201);
    const res = await post(payload({ company: { cnpj: '12ABC34501DE35' }, admin: { email: 'CAMILA@sorrisocentral.test' } })).expect(409);
    expect(res.body.code).toBe('USER_EMAIL_TAKEN');
    expect(res.body.fields).toEqual({ 'admin.email': 'Este e-mail já está em uso.' });
    expect(await count('companies')).toBe(1);
  });

  it.each([
    ['curta1', 'pelo menos 8'],
    ['somenteletras', 'número'],
    ['12345678', 'letra'],
  ])('recusa senha fraca "%s"', async (password, hint) => {
    const res = await post(payload({ admin: { password } })).expect(400);
    expect(res.body.fields['admin.password']).toContain(hint);
  });

  it('valida campos obrigatórios e formatos', async () => {
    const res = await post({
      company: { legalName: '  ', tradeName: '', cnpj: '', email: 'nao-e-email', phone: '123' },
      admin: { name: '', email: 'x', password: 'senhaForte123' },
    }).expect(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(
      ['admin.email', 'admin.name', 'company.cnpj', 'company.email', 'company.legalName', 'company.phone', 'company.tradeName'].sort(),
    );
  });

  it('recusa corpo sem os blocos company/admin', async () => {
    const res = await post({}).expect(400);
    expect(res.body.fields).toMatchObject({ company: expect.any(String), admin: expect.any(String) });
  });

  it('não aceita campos fora do contrato (id, status, cargo, company_id)', async () => {
    const res = await post({
      ...payload({ company: { id: 'x', status: 'inactive' }, admin: { role: 'dentist', companyId: 'x' } }),
      company_id: 'outra-clinica',
    }).expect(400);
    expect(res.body.fields).toMatchObject({
      company_id: 'Campo não permitido.',
      'company.id': 'Campo não permitido.',
      'company.status': 'Campo não permitido.',
      'admin.role': 'Campo não permitido.',
      'admin.companyId': 'Campo não permitido.',
    });
    expect(await count('companies')).toBe(0);
  });

  it('JSON malformado vira 400 no formato padrão', async () => {
    const res = await request(app.getHttpServer())
      .post(URL)
      .set('Content-Type', 'application/json')
      .send('{"company":')
      .expect(400);
    expect(res.body).toMatchObject({ statusCode: 400, code: 'BAD_REQUEST', path: URL });
  });

  it('cadastros simultâneos com o mesmo CNPJ: só um é criado, os outros recebem 409', async () => {
    const attempts = await Promise.all(
      [1, 2, 3, 4].map((i) => post(payload({ admin: { email: `admin${i}@x.test` } }))),
    );
    const statuses = attempts.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409]);
    expect(await count('companies')).toBe(1);
    expect(await count('users')).toBe(1);
  });
});

describe('GET /api/v1/health', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    ({ app } = await createTestApp());
  });
  afterAll(async () => {
    await app.close();
  });

  it('informa API e banco disponíveis', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('rota inexistente devolve 404 no formato padrão', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/nao-existe').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, code: 'NOT_FOUND', message: 'Recurso não encontrado.' });
  });
});
