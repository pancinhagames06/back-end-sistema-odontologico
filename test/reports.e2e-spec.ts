import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { ContractTemplate } from '../src/modules/contract-templates/entities/contract-template.entity';
import { ReportTooth } from '../src/modules/reports/entities/report-tooth.entity';
import { Report } from '../src/modules/reports/entities/report.entity';
import { User } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';
const CONTRACT = 'Confirme que o contrato foi assinado pelo paciente para continuar.';
const PROCEDURE_MSG = 'Escolha um procedimento em andamento deste paciente.';

describe('Relatórios', () => {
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
  const create = (body: object, token = tokenA) => http().post('/api/v1/reports').set(auth(token)).send(body);
  const list = (query = '', token = tokenA) => http().get(`/api/v1/reports${query}`).set(auth(token));
  const get = (id: string, token = tokenA) => http().get(`/api/v1/reports/${id}`).set(auth(token));
  const edit = (id: string, body: object, token = tokenA) => http().patch(`/api/v1/reports/${id}`).set(auth(token)).send(body);
  const valid = () => ({
    patientId: w.patientA1.id,
    title: ' Avaliação inicial ',
    assessment: ' Cárie no 26. ',
    observations: '',
    teeth: ['26', '16', '11'],
    sharedWithPatient: false,
    procedureId: '',
    contractSigned: true,
  });
  const createOk = async (body: object = {}, token = tokenA) => (await create({ ...valid(), ...body }, token).expect(201)).body as { id: string };
  const procedure = async (body: object = {}, token = tokenA) =>
    (await http().post('/api/v1/procedures').set(auth(token)).send({ patientId: w.patientA1.id, title: 'Ortodontia', contractSigned: true, ...body }).expect(201)).body as { id: string };
  const setProcStatus = (id: string, status: string, token = tokenA) =>
    http().patch(`/api/v1/procedures/${id}/status`).set(auth(token)).send({ status }).expect(200);

  describe('acesso', () => {
    it('sem token 401; admin e cliente não usam as rotas do dentista; dentista não usa a do admin', async () => {
      await http().get('/api/v1/reports').expect(401);
      for (const email of [w.adminA.email, w.client.email]) {
        const token = await login(email);
        await list('', token).expect(403);
        await create(valid(), token).expect(403);
      }
      await http().get('/api/v1/admin/reports').set(auth(tokenA)).expect(403);
    });
  });

  describe('criação (R8–R11)', () => {
    it('avulso: dentista, clínica, data, categoria e assinatura do servidor; dentes FDI ordenados; auditado', async () => {
      const before = Date.now();
      const res = await create(valid()).expect(201);
      expect(res.body).toMatchObject({
        title: 'Avaliação inicial',
        assessment: 'Cárie no 26.',
        observations: null,
        category: 'Atendimento',
        teeth: ['16', '11', '26'],
        sharedWithPatient: false,
        procedure: null,
        isAuthor: true,
        patient: { id: w.patientA1.id, name: 'Maria Souza' },
        dentist: { id: w.dentistA.id, name: 'Dentista A' },
        contract: { templateName: null },
      });
      expect(new Date(res.body.contract.signedAt as string).getTime()).toBeGreaterThanOrEqual(before - 1000);
      expect(await db.getRepository(Report).findOneByOrFail({ id: res.body.id as string })).toMatchObject({ companyId: w.companyA.id, dentistId: w.dentistA.id });
      expect(await db.getRepository(ReportTooth).countBy({ reportId: res.body.id as string, companyId: w.companyA.id })).toBe(3);
      expect(await db.getRepository(AuditLog).count({ where: { action: 'report.create', entityId: res.body.id as string } })).toBe(1);
    });

    it('em procedimento em andamento do mesmo paciente: categoria "Acompanhamento" (D14)', async () => {
      const proc = await procedure();
      const res = await create({ ...valid(), procedureId: proc.id }).expect(201);
      expect(res.body).toMatchObject({ category: 'Acompanhamento', procedure: { id: proc.id, title: 'Ortodontia', status: 'in_progress' } });
    });

    it('procedimento concluído, de outro paciente ou de outra clínica: 400 e nada é criado (R10, R17)', async () => {
      const done = await procedure();
      await setProcStatus(done.id, 'completed');
      const otherPatient = await procedure({ patientId: w.patientA2.id });
      const otherClinic = (await http().post('/api/v1/procedures').set(auth(tokenB)).send({ patientId: w.patientB1.id, title: 'B', contractSigned: true }).expect(201)).body as { id: string };
      for (const procedureId of [done.id, otherPatient.id, otherClinic.id, '3c2b1a09-8f7e-4d6c-9b5a-4f3e2d1c0b0a']) {
        expect((await create({ ...valid(), procedureId }).expect(400)).body.fields).toEqual({ procedureId: PROCEDURE_MSG });
      }
      expect(await db.getRepository(Report).count()).toBe(0);
    });

    it('contrato obrigatório (R9); título e conteúdo obrigatórios; dentes fora do FDI ou repetidos', async () => {
      for (const contractSigned of [undefined, false, 'true']) {
        expect((await create({ ...valid(), contractSigned }).expect(400)).body.fields).toEqual({ contractSigned: CONTRACT });
      }
      const res = await create({ ...valid(), title: ' ', assessment: undefined, teeth: ['19', '11', '11', 51] }).expect(400);
      expect(Object.keys(res.body.fields).sort()).toEqual(['assessment', 'teeth', 'title']);
      expect(res.body.fields.assessment).toBe('Escreva o conteúdo do relatório.');
      expect((await create({ ...valid(), teeth: ['09'] }).expect(400)).body.fields.teeth).toBe('Dente inválido (use a numeração FDI, ex.: 11, 36).');
      expect(await db.getRepository(Report).count()).toBe(0);
    });

    it('dados de controle no corpo são recusados (R8); paciente de outra clínica: 400 sem revelar', async () => {
      const forged = await create({ ...valid(), dentistId: w.dentistA2.id, companyId: w.companyB.id, category: 'X', createdAt: '2020-01-01', contractSignedAt: '2020-01-01', contractTemplateName: 'x.pdf' }).expect(400);
      expect(Object.keys(forged.body.fields).sort()).toEqual(['category', 'companyId', 'contractSignedAt', 'contractTemplateName', 'createdAt', 'dentistId']);
      expect((await create({ ...valid(), patientId: w.patientB1.id }).expect(400)).body.fields).toEqual({ patientId: 'Paciente não encontrado na sua clínica.' });
    });

    it('o nome do PDF é o do contrato padrão do autor', async () => {
      await db.getRepository(ContractTemplate).save(db.getRepository(ContractTemplate).create({
        companyId: w.companyA.id, dentistId: w.dentistA.id, fileName: 'contrato.pdf', mimeType: 'application/pdf', sizeBytes: 10, storageKey: 'k',
      }));
      expect((await create(valid()).expect(201)).body.contract.templateName).toBe('contrato.pdf');
    });
  });

  describe('leitura (R6, D10)', () => {
    it('qualquer dentista da clínica lê; cada leitura auditada; outra clínica 404; id inválido 404', async () => {
      const rep = await createOk();
      const res = await get(rep.id, tokenA2).expect(200);
      expect(res.body).toMatchObject({ assessment: 'Cárie no 26.', isAuthor: false });
      await get(rep.id, tokenA2).expect(200);
      expect(await db.getRepository(AuditLog).count({ where: { action: 'report.read', entityId: rep.id, userId: w.dentistA2.id } })).toBe(2);
      await get(rep.id, tokenB).expect(404);
      await get('abc').expect(404);
    });

    it('lista: mais recentes primeiro, sem conteúdo clínico; filtros por paciente, procedimento e busca; outra clínica não vê', async () => {
      const proc = await procedure();
      await createOk({ title: 'Primeiro' });
      await createOk({ title: 'Segundo', patientId: w.patientA2.id }, tokenA2);
      await createOk({ title: 'Terceiro', procedureId: proc.id });
      const res = await list().expect(200);
      expect(res.body.data.map((r: { title: string }) => r.title)).toEqual(['Terceiro', 'Segundo', 'Primeiro']);
      expect(res.body.data.map((r: { isAuthor: boolean }) => r.isAuthor)).toEqual([true, false, true]);
      expect(JSON.stringify(res.body)).not.toContain('Cárie');
      const titles = async (q: string) => ((await list(q).expect(200)).body.data as { title: string }[]).map((r) => r.title);
      expect(await titles(`?patientId=${w.patientA2.id}`)).toEqual(['Segundo']);
      expect(await titles(`?procedureId=${proc.id}`)).toEqual(['Terceiro']);
      expect(await titles('?q=joao')).toEqual(['Segundo']);
      expect(await titles('?q=PRIMEIRO')).toEqual(['Primeiro']);
      expect(await titles('?pageSize=1&page=3')).toEqual(['Primeiro']);
      expect((await list('', tokenB).expect(200)).body.data).toEqual([]);
    });

    it('o procedimento mostra a contagem de relatórios', async () => {
      const proc = await procedure();
      await createOk({ procedureId: proc.id });
      await createOk({ procedureId: proc.id }, tokenA2);
      expect((await http().get(`/api/v1/procedures/${proc.id}`).set(auth(tokenA)).expect(200)).body.reportCount).toBe(2);
    });
  });

  describe('edição e compartilhamento (R7, R9, R10)', () => {
    it('autor edita só o que enviou; dentes trocados; observações "" apagam; assinatura e datas preservadas; auditado', async () => {
      const rep = await createOk({ observations: 'Retorno em 15 dias' });
      const before = (await get(rep.id).expect(200)).body;
      const res = await edit(rep.id, { title: 'Avaliação revisada', teeth: ['36'], observations: '' }).expect(200);
      expect(res.body).toMatchObject({ title: 'Avaliação revisada', assessment: 'Cárie no 26.', teeth: ['36'], observations: null });
      expect(res.body.contract).toEqual(before.contract);
      expect(res.body.createdAt).toBe(before.createdAt);
      expect(await db.getRepository(AuditLog).count({ where: { action: 'report.update', entityId: rep.id } })).toBe(1);
      await edit(rep.id, { title: 'Avaliação revisada', teeth: ['36'] }).expect(200); // sem mudança
      expect(await db.getRepository(AuditLog).count({ where: { action: 'report.update', entityId: rep.id } })).toBe(1);
    });

    it('compartilhar e deixar de compartilhar: só o autor; auditado separadamente', async () => {
      const rep = await createOk();
      expect((await edit(rep.id, { sharedWithPatient: true }).expect(200)).body.sharedWithPatient).toBe(true);
      await edit(rep.id, { sharedWithPatient: false }).expect(200);
      const actions = (await db.getRepository(AuditLog).findBy({ entityId: rep.id })).map((l) => l.action).sort();
      expect(actions).toEqual(['report.create', 'report.share', 'report.unshare']);
    });

    it('outro dentista da clínica lê mas não edita (403); de outra clínica: 404; nada muda', async () => {
      const rep = await createOk();
      expect((await edit(rep.id, { title: 'x' }, tokenA2).expect(403)).body).toMatchObject({
        code: 'REPORT_NOT_AUTHOR',
        message: 'Somente o dentista responsável pode alterar este relatório.',
      });
      await edit(rep.id, { sharedWithPatient: true }, tokenA2).expect(403);
      await edit(rep.id, { title: 'x' }, tokenB).expect(404);
      expect(await db.getRepository(Report).findOneByOrFail({ id: rep.id })).toMatchObject({ title: 'Avaliação inicial', sharedWithPatient: false });
    });

    it('vínculo atual vale mesmo concluído; trocar exige em andamento; remover vira avulso (R10, D14)', async () => {
      const proc = await procedure();
      const other = await procedure({ title: 'Clareamento' });
      const rep = await createOk({ procedureId: proc.id });
      await setProcStatus(proc.id, 'completed');
      await edit(rep.id, { title: 'Ainda no concluído', procedureId: proc.id }).expect(200);
      await setProcStatus(other.id, 'completed');
      expect((await edit(rep.id, { procedureId: other.id }).expect(400)).body.fields).toEqual({ procedureId: PROCEDURE_MSG });
      await setProcStatus(other.id, 'in_progress');
      expect((await edit(rep.id, { procedureId: other.id }).expect(200)).body).toMatchObject({ category: 'Acompanhamento', procedure: { id: other.id } });
      expect((await edit(rep.id, { procedureId: null }).expect(200)).body).toMatchObject({ category: 'Atendimento', procedure: null });
    });

    it('paciente, dentista, categoria e assinatura não mudam por aqui', async () => {
      const rep = await createOk();
      const res = await edit(rep.id, { patientId: w.patientA2.id, dentistId: w.dentistA2.id, category: 'X', contractSigned: false, createdAt: '2020-01-01' }).expect(400);
      expect(Object.keys(res.body.fields).sort()).toEqual(['category', 'contractSigned', 'createdAt', 'dentistId', 'patientId']);
    });
  });

  describe('admin: só metadados (R13)', () => {
    let admin: string;
    beforeEach(async () => {
      admin = await login(w.adminA.email);
    });
    const adminList = (query = '') => http().get(`/api/v1/admin/reports${query}`).set(auth(admin));

    it('lista da clínica com metadados e nunca o conteúdo nem as observações', async () => {
      const proc = await procedure();
      await createOk({ assessment: 'CONTEUDO-SIGILOSO', observations: 'OBS-SIGILOSA', procedureId: proc.id, sharedWithPatient: true });
      await createOk({ assessment: 'CONTEUDO-SIGILOSO' }, tokenA2);
      const res = await adminList().expect(200);
      expect(res.body.meta.total).toBe(2);
      const item = res.body.data[1];
      expect(Object.keys(item).sort()).toEqual(['category', 'contractSignedAt', 'createdAt', 'dentist', 'id', 'patient', 'procedure', 'sharedWithPatient', 'teeth', 'title', 'updatedAt']);
      expect(item).toMatchObject({ category: 'Acompanhamento', procedure: { title: 'Ortodontia' }, sharedWithPatient: true, teeth: ['16', '11', '26'] });
      const raw = JSON.stringify(res.body);
      expect(raw).not.toContain('SIGILOS');
      expect(raw).not.toContain('assessment');
      expect(raw).not.toContain('observations');
    });

    it('filtros: paciente, dentista, compartilhado, período (calendário de São Paulo); outra clínica não aparece', async () => {
      const a = await createOk({ sharedWithPatient: true });
      await createOk({ patientId: w.patientA2.id }, tokenA2);
      const ids = async (q: string) => ((await adminList(q).expect(200)).body.data as { id: string }[]).map((r) => r.id);
      expect(await ids(`?dentistId=${w.dentistA.id}`)).toEqual([a.id]);
      expect(await ids(`?patientId=${w.patientA1.id}&shared=yes`)).toEqual([a.id]);
      expect(await ids('?shared=no')).toHaveLength(1);
      // 23:30 de 31/12 em São Paulo = 02:30 de 01/01 em UTC: conta como 31/12
      await db.getRepository(Report).update({ id: a.id }, { createdAt: new Date('2026-01-01T02:30:00Z') });
      expect(await ids('?from=2025-12-31&to=2025-12-31')).toEqual([a.id]);
      expect(await ids('?from=2026-01-01&to=2026-01-01')).toEqual([]);
      expect((await adminList('?from=31/12/2025&shared=talvez').expect(400)).body.fields).toMatchObject({ from: 'Data inválida.', shared: 'Use yes ou no.' });
    });
  });
});
