import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { ContractTemplate } from '../src/modules/contract-templates/entities/contract-template.entity';
import { Procedure } from '../src/modules/procedures/entities/procedure.entity';
import { Report } from '../src/modules/reports/entities/report.entity';
import { User } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';
const CONTRACT = 'Confirme que o contrato foi assinado pelo paciente para continuar.';

describe('Procedimentos (dentista)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  let tokenA: string;
  let tokenA2: string;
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
    const hash = await app.get(PasswordHasher).hash(PASSWORD);
    await db.createQueryBuilder().update(User).set({ passwordHash: hash }).where('id IS NOT NULL').execute();
    [tokenA, tokenA2, tokenB] = await Promise.all([w.dentistA, w.dentistA2, w.dentistB].map((u) => login(u.email)));
  });

  async function login(email: string): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ email, password: PASSWORD }).expect(200);
    return res.body.accessToken as string;
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const create = (body: object, token = tokenA) => http().post('/api/v1/procedures').set(auth(token)).send(body);
  const list = (query = '', token = tokenA) => http().get(`/api/v1/procedures${query}`).set(auth(token));
  const get = (id: string, token = tokenA) => http().get(`/api/v1/procedures/${id}`).set(auth(token));
  const edit = (id: string, body: object, token = tokenA) => http().patch(`/api/v1/procedures/${id}`).set(auth(token)).send(body);
  const status = (id: string, s: string, token = tokenA) =>
    http().patch(`/api/v1/procedures/${id}/status`).set(auth(token)).send({ status: s });
  const valid = () => ({ patientId: w.patientA1.id, title: '  Tratamento ortodôntico ', description: 'Aparelho fixo', contractSigned: true });
  const createOk = async (body: object = {}, token = tokenA) => (await create({ ...valid(), ...body }, token).expect(201)).body as { id: string };

  describe('acesso', () => {
    it('sem token 401; admin e cliente 403', async () => {
      await http().get('/api/v1/procedures').expect(401);
      for (const email of [w.adminA.email, w.client.email]) {
        const token = await login(email);
        expect((await list('', token).expect(403)).body.code).toBe('FORBIDDEN_ROLE');
        await create(valid(), token).expect(403);
      }
    });
  });

  describe('criação (R14, R8)', () => {
    it('nasce em andamento, com o dentista logado, a clínica dele e a assinatura registrada pelo servidor; auditado', async () => {
      const before = Date.now();
      const res = await create(valid()).expect(201);
      expect(res.body).toMatchObject({
        title: 'Tratamento ortodôntico',
        description: 'Aparelho fixo',
        status: 'in_progress',
        completedAt: null,
        patient: { id: w.patientA1.id, name: 'Maria Souza' },
        dentist: { id: w.dentistA.id, name: 'Dentista A' },
        isResponsible: true,
        acceptsReports: true,
        reportCount: 0,
        contract: { templateName: null },
      });
      expect(new Date(res.body.contract.signedAt as string).getTime()).toBeGreaterThanOrEqual(before - 1000);
      const row = await db.getRepository(Procedure).findOneByOrFail({ id: res.body.id as string });
      expect(row).toMatchObject({ companyId: w.companyA.id, dentistId: w.dentistA.id });
      expect(await db.getRepository(AuditLog).count({ where: { action: 'procedure.create', entityId: row.id } })).toBe(1);
    });

    it('sem contrato confirmado: 400 com a mensagem do front; nada é criado', async () => {
      for (const contractSigned of [undefined, false, 'true', 1]) {
        const res = await create({ ...valid(), contractSigned }).expect(400);
        expect(res.body.fields).toEqual({ contractSigned: CONTRACT });
      }
      expect(await db.getRepository(Procedure).count()).toBe(0);
    });

    it('nome obrigatório; paciente inválido; dados de controle no corpo são recusados', async () => {
      expect((await create({ ...valid(), title: '  ' }).expect(400)).body.fields).toEqual({ title: 'Informe o nome do procedimento.' });
      expect((await create({ ...valid(), patientId: 'x' }).expect(400)).body.fields).toEqual({ patientId: 'Escolha o paciente.' });
      const forged = await create({ ...valid(), dentistId: w.dentistA2.id, companyId: w.companyB.id, status: 'completed', contractSignedAt: '2020-01-01', contractTemplateName: 'falso.pdf' }).expect(400);
      expect(Object.keys(forged.body.fields).sort()).toEqual(['companyId', 'contractSignedAt', 'contractTemplateName', 'dentistId', 'status']);
    });

    it('paciente de outra clínica: 400 sem revelar o paciente; nada é criado', async () => {
      const res = await create({ ...valid(), patientId: w.patientB1.id }).expect(400);
      expect(res.body.fields).toEqual({ patientId: 'Paciente não encontrado na sua clínica.' });
      expect(await db.getRepository(Procedure).count()).toBe(0);
    });

    it('o nome do PDF registrado é o do contrato padrão do próprio dentista', async () => {
      await db.getRepository(ContractTemplate).save(db.getRepository(ContractTemplate).create({
        companyId: w.companyA.id, dentistId: w.dentistA.id, fileName: 'contrato-ortodontia.pdf', mimeType: 'application/pdf', sizeBytes: 1000, storageKey: 'k1',
      }));
      expect((await create(valid()).expect(201)).body.contract.templateName).toBe('contrato-ortodontia.pdf');
      expect((await create(valid(), tokenA2).expect(201)).body.contract.templateName).toBeNull(); // A2 não enviou contrato
    });
  });

  describe('listagem e detalhe (R15)', () => {
    it('qualquer dentista da clínica vê; em andamento primeiro e mais recentes antes; outra clínica não vê', async () => {
      const first = await createOk({ title: 'Primeiro' });
      const second = await createOk({ title: 'Segundo', patientId: w.patientA2.id }, tokenA2);
      const third = await createOk({ title: 'Terceiro' });
      await status(first.id, 'completed').expect(200);
      const res = await list('', tokenA2).expect(200);
      expect(res.body.data.map((p: { title: string }) => p.title)).toEqual(['Terceiro', 'Segundo', 'Primeiro']);
      expect(res.body.data.map((p: { isResponsible: boolean }) => p.isResponsible)).toEqual([false, true, false]);
      expect(res.body.meta.total).toBe(3);
      expect((await list('', tokenB).expect(200)).body.data).toEqual([]);
      await get(third.id, tokenB).expect(404);
      expect((await get(second.id).expect(200)).body).toMatchObject({ title: 'Segundo', isResponsible: false, patient: { name: 'João Lima' } });
    });

    it('filtros: busca por procedimento ou paciente, status, paciente, só os meus; paginação; query inválida', async () => {
      await createOk({ title: 'Canal' });
      await createOk({ title: 'Clareamento', patientId: w.patientA2.id }, tokenA2);
      const titles = async (q: string) => ((await list(q).expect(200)).body.data as { title: string }[]).map((p) => p.title);
      expect(await titles('?q=CANAL')).toEqual(['Canal']);
      expect(await titles('?q=joao')).toEqual(['Clareamento']);
      expect(await titles(`?patientId=${w.patientA1.id}`)).toEqual(['Canal']);
      expect(await titles('?mine=true')).toEqual(['Canal']);
      expect(await titles('?status=completed')).toEqual([]);
      expect(await titles('?pageSize=1&page=2')).toEqual(['Canal']);
      expect(Object.keys((await list('?status=x&mine=sim&patientId=1').expect(400)).body.fields).sort()).toEqual(['mine', 'patientId', 'status']);
    });

    it('conta os relatórios do procedimento', async () => {
      const proc = await createOk();
      const reports = db.getRepository(Report);
      for (let i = 0; i < 2; i++) {
        await reports.save(reports.create({
          companyId: w.companyA.id, patientId: w.patientA1.id, dentistId: w.dentistA.id, procedureId: proc.id,
          title: `Acompanhamento ${i}`, category: 'Acompanhamento', assessment: 'ok', contractSignedAt: new Date(),
        }));
      }
      expect((await get(proc.id).expect(200)).body.reportCount).toBe(2);
      expect((await list().expect(200)).body.data[0].reportCount).toBe(2);
    });

    it('id inválido ou inexistente: 404', async () => {
      await get('abc').expect(404);
      await get('3c2b1a09-8f7e-4d6c-9b5a-4f3e2d1c0b0a').expect(404);
    });
  });

  describe('edição, conclusão e reabertura (R16, R17)', () => {
    it('responsável edita nome e descrição; "" apaga a descrição; sem mudança não audita', async () => {
      const proc = await createOk();
      const res = await edit(proc.id, { title: 'Ortodontia', description: '' }).expect(200);
      expect(res.body).toMatchObject({ title: 'Ortodontia', description: null });
      await edit(proc.id, { title: 'Ortodontia' }).expect(200);
      expect(await db.getRepository(AuditLog).count({ where: { action: 'procedure.update', entityId: proc.id } })).toBe(1);
    });

    it('outro dentista da clínica vê mas não altera (403); de outra clínica: 404; nada muda', async () => {
      const proc = await createOk();
      expect((await edit(proc.id, { title: 'x' }, tokenA2).expect(403)).body).toMatchObject({
        code: 'PROCEDURE_NOT_RESPONSIBLE',
        message: 'Somente o dentista responsável pode alterar este procedimento.',
      });
      await status(proc.id, 'completed', tokenA2).expect(403);
      await edit(proc.id, { title: 'x' }, tokenB).expect(404);
      await status(proc.id, 'completed', tokenB).expect(404);
      expect(await db.getRepository(Procedure).findOneByOrFail({ id: proc.id })).toMatchObject({ title: 'Tratamento ortodôntico', status: 'in_progress' });
    });

    it('campos de controle não mudam por aqui', async () => {
      const proc = await createOk();
      const res = await edit(proc.id, { patientId: w.patientA2.id, dentistId: w.dentistA2.id, status: 'completed', contractSigned: false }).expect(400);
      expect(Object.keys(res.body.fields).sort()).toEqual(['contractSigned', 'dentistId', 'patientId', 'status']);
    });

    it('concluir registra a data e não aceita mais relatórios; reabrir volta a aceitar; repetir não muda; auditado', async () => {
      const proc = await createOk();
      const done = await status(proc.id, 'completed').expect(200);
      expect(done.body).toMatchObject({ status: 'completed', acceptsReports: false });
      expect(done.body.completedAt).not.toBeNull();
      await status(proc.id, 'completed').expect(200);
      const reopened = await status(proc.id, 'in_progress').expect(200);
      expect(reopened.body).toMatchObject({ status: 'in_progress', acceptsReports: true, completedAt: null });
      const actions = (await db.getRepository(AuditLog).findBy({ entityId: proc.id })).map((l) => l.action).sort();
      expect(actions).toEqual(['procedure.complete', 'procedure.create', 'procedure.reopen']);
      await status(proc.id, 'cancelado').expect(400);
    });

    it('a edição preserva a assinatura do contrato (R8)', async () => {
      const proc = await createOk();
      const before = (await get(proc.id).expect(200)).body.contract;
      await edit(proc.id, { title: 'Outro nome' }).expect(200);
      await status(proc.id, 'completed').expect(200);
      expect((await get(proc.id).expect(200)).body.contract).toEqual(before);
    });
  });
});
