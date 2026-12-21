import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { ContractTemplate } from '../src/modules/contract-templates/entities/contract-template.entity';
import { safeFileName } from '../src/modules/contract-templates/contract-templates.service';
import { User } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';
const STORAGE = resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage-test');
const pdf = (text = 'contrato') => Buffer.from(`%PDF-1.4\n% ${text}\n%%EOF\n`);
const storedFiles = () => (existsSync(`${STORAGE}/contracts`) ? readdirSync(`${STORAGE}/contracts`) : []);

describe('Contrato padrão do dentista (R18)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  let tokenA: string;
  let tokenA2: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    expect(STORAGE).toMatch(/test/); // nunca apaga a pasta de desenvolvimento
    rmSync(STORAGE, { recursive: true, force: true });
    ({ app, dataSource: db } = await createTestApp());
  });
  afterAll(async () => {
    await app.close();
    rmSync(STORAGE, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await truncateAllTables(db);
    rmSync(`${STORAGE}/contracts`, { recursive: true, force: true });
    w = await seedWorld(db);
    const hash = await app.get(PasswordHasher).hash(PASSWORD);
    await db.createQueryBuilder().update(User).set({ passwordHash: hash }).where('id IS NOT NULL').execute();
    [tokenA, tokenA2] = await Promise.all([w.dentistA, w.dentistA2].map((u) => login(u.email)));
  });

  async function login(email: string): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return res.body.accessToken as string;
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const upload = (data: Buffer, filename = 'contrato-padrao.pdf', token = tokenA, field = 'file') =>
    http().put('/api/v1/me/contract-template').set(auth(token)).attach(field, data, { filename, contentType: 'application/pdf' });
  const info = (token = tokenA) => http().get('/api/v1/me/contract-template').set(auth(token));
  const download = (token = tokenA) =>
    http()
      .get('/api/v1/me/contract-template/file')
      .set(auth(token))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
  const procedure = async () =>
    (await http().post('/api/v1/procedures').set(auth(tokenA)).send({ patientId: w.patientA1.id, title: 'Ortodontia', contractSigned: true }).expect(201)).body as { id: string; contract: { templateName: string | null } };

  it('nome do arquivo: só o nome, sem pastas nem controles, sempre .pdf', () => {
    expect(safeFileName('../../etc/passwd.pdf')).toBe('passwd.pdf');
    expect(safeFileName('C:\\Users\\x\\contrato.PDF')).toBe('contrato.PDF');
    expect(safeFileName('sem-extensao')).toBe('sem-extensao.pdf');
    expect(safeFileName('')).toBe('contrato.pdf');
  });

  it('só dentista: admin e cliente 403', async () => {
    for (const email of [w.adminA.email, w.client.email]) {
      const token = await login(email);
      await info(token).expect(403);
      await upload(pdf(), 'x.pdf', token).expect(403);
    }
  });

  it('sem contrato: template null; baixar e remover 404', async () => {
    expect((await info().expect(200)).body).toEqual({ template: null });
    expect((await download().expect(404)).body).toBeDefined();
    expect((await http().delete('/api/v1/me/contract-template').set(auth(tokenA)).expect(404)).body.code).toBe('CONTRACT_TEMPLATE_NOT_FOUND');
  });

  it('enviar: grava o arquivo fora do banco com chave gerada, guarda os metadados, audita; baixar devolve o mesmo PDF', async () => {
    const data = pdf('meu contrato');
    const res = await upload(data, 'contrato-básico.pdf').expect(200);
    expect(res.body.template).toEqual({ fileName: 'contrato-básico.pdf', sizeBytes: data.length, mimeType: 'application/pdf', uploadedAt: expect.any(String) });
    const row = await db.getRepository(ContractTemplate).findOneByOrFail({ dentistId: w.dentistA.id });
    expect(row.companyId).toBe(w.companyA.id);
    expect(row.storageKey).toMatch(/^contracts\/[0-9a-f-]{36}\.pdf$/);
    expect(storedFiles()).toEqual([row.storageKey.split('/')[1]]);
    expect(JSON.stringify(res.body)).not.toContain(row.storageKey); // a chave interna nunca sai
    expect(await db.getRepository(AuditLog).count({ where: { action: 'contract_template.upload', userId: w.dentistA.id } })).toBe(1);

    const file = await download().expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['content-disposition']).toBe(`attachment; filename="contrato.pdf"; filename*=UTF-8''${encodeURIComponent('contrato-básico.pdf')}`);
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(file.body as Buffer, data)).toBe(0);
  });

  it('cada dentista tem o seu: o colega não vê nem baixa o contrato do outro', async () => {
    await upload(pdf()).expect(200);
    expect((await info(tokenA2).expect(200)).body).toEqual({ template: null });
    await download(tokenA2).expect(404);
  });

  it('substituir: o arquivo antigo some; assinaturas já registradas mantêm o nome antigo; as novas usam o novo', async () => {
    await upload(pdf('v1'), 'contrato-v1.pdf').expect(200);
    const before = await procedure();
    const res = await upload(pdf('versão 2'), 'contrato-v2.pdf').expect(200);
    expect(res.body.template.fileName).toBe('contrato-v2.pdf');
    expect(storedFiles()).toHaveLength(1);
    expect(Buffer.compare((await download().expect(200)).body as Buffer, pdf('versão 2'))).toBe(0);
    expect((await http().get(`/api/v1/procedures/${before.id}`).set(auth(tokenA)).expect(200)).body.contract.templateName).toBe('contrato-v1.pdf');
    expect((await procedure()).contract.templateName).toBe('contrato-v2.pdf');
    expect(await db.getRepository(AuditLog).count({ where: { action: 'contract_template.replace' } })).toBe(1);
  });

  it('remover: apaga o arquivo e o registro; assinaturas antigas continuam; novas ficam sem nome', async () => {
    await upload(pdf()).expect(200);
    const before = await procedure();
    await http().delete('/api/v1/me/contract-template').set(auth(tokenA)).expect(204);
    expect((await info().expect(200)).body).toEqual({ template: null });
    expect(storedFiles()).toEqual([]);
    expect((await http().get(`/api/v1/procedures/${before.id}`).set(auth(tokenA)).expect(200)).body.contract.templateName).toBe('contrato-padrao.pdf');
    expect((await procedure()).contract.templateName).toBeNull();
    expect(await db.getRepository(AuditLog).count({ where: { action: 'contract_template.remove' } })).toBe(1);
  });

  it('recusados com as mensagens do front e sem deixar arquivo: não-PDF, vazio, sem arquivo, campo errado', async () => {
    const notPdf = await upload(Buffer.from('não sou um pdf'), 'falso.pdf').expect(400);
    expect(notPdf.body).toMatchObject({ code: 'CONTRACT_FILE_INVALID', fields: { file: 'Envie o contrato em formato PDF.' } });
    expect((await upload(Buffer.alloc(0), 'vazio.pdf').expect(400)).body.fields).toEqual({ file: 'O arquivo está vazio.' });
    const none = await http().put('/api/v1/me/contract-template').set(auth(tokenA)).send({}).expect(400);
    expect(none.body).toMatchObject({ code: 'CONTRACT_FILE_REQUIRED', fields: { file: 'Escolha um arquivo PDF.' } });
    expect((await upload(pdf(), 'x.pdf', tokenA, 'documento').expect(400)).body.code).toBe('CONTRACT_FILE_REQUIRED');
    expect(storedFiles()).toEqual([]);
    expect(await db.getRepository(ContractTemplate).count()).toBe(0);
  });

  it('acima de 10 MB: 413 com a mensagem do front; exatamente 10 MB é aceito', async () => {
    const big = Buffer.concat([pdf(), Buffer.alloc(10 * 1024 * 1024 + 1 - pdf().length, 0x20)]);
    const res = await upload(big, 'grande.pdf').expect(413);
    expect(res.body).toMatchObject({ code: 'CONTRACT_FILE_TOO_LARGE', message: 'O PDF deve ter no máximo 10 MB.' });
    expect(storedFiles()).toEqual([]);
    const limit = Buffer.concat([pdf(), Buffer.alloc(10 * 1024 * 1024 - pdf().length, 0x20)]);
    expect((await upload(limit, 'limite.pdf').expect(200)).body.template.sizeBytes).toBe(10 * 1024 * 1024);
  });
});
