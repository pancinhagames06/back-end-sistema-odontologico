import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { Anamnesis } from '../src/modules/patients/entities/anamnesis.entity';
import { Patient } from '../src/modules/patients/entities/patient.entity';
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
const newPatient = () => ({
  name: 'Marina Oliveira',
  email: 'Marina@Email.TEST',
  cpf: '333.333.333-33',
  phone: '(11) 90000-0000',
  birthDate: '1990-04-18',
  anamnesis: anamnesis(),
});

describe('Pacientes e anamnese (dentista)', () => {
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
  const list = (query = '', token = tokenA) => http().get(`/api/v1/patients${query}`).set(auth(token));
  const readAnamnesis = (id: string, token = tokenA) => http().get(`/api/v1/patients/${id}/anamnesis`).set(auth(token));
  const putAnamnesis = (id: string, body: object, token = tokenA) =>
    http().put(`/api/v1/patients/${id}/anamnesis`).set(auth(token)).send(body);

  describe('acesso', () => {
    it('sem token: 401; admin e cliente: 403 em todas as rotas (nunca veem anamnese, R4)', async () => {
      await http().get('/api/v1/patients').expect(401);
      for (const email of [w.adminA.email, w.client.email]) {
        const token = await login(email);
        await list('', token).expect(403);
        await readAnamnesis(w.patientA1.id, token).expect(403);
        await putAnamnesis(w.patientA1.id, anamnesis(), token).expect(403);
      }
    });
  });

  describe('busca', () => {
    it('só pacientes da clínica do dentista, em ordem de nome (R1)', async () => {
      const res = await list().expect(200);
      expect(res.body.data.map((p: Patient) => p.name)).toEqual(['João Lima', 'Maria Souza']);
      expect(res.body.data.map((p: Patient) => p.id)).not.toContain(w.patientB1.id);
      expect(res.body.meta).toEqual({ page: 1, pageSize: 20, total: 2, totalPages: 1 });
      expect((await list('', tokenB).expect(200)).body.data.map((p: Patient) => p.id)).toEqual([w.patientB1.id]);
    });

    it('nome sem acento/maiúscula, e-mail, CPF com ou sem pontuação; dígitos no meio do texto não buscam CPF', async () => {
      const names = async (q: string): Promise<string[]> =>
        ((await list(`?q=${encodeURIComponent(q)}`).expect(200)).body.data as Patient[]).map((p) => p.name);
      expect(await names('JOAO')).toEqual(['João Lima']);
      expect(await names('11111111111@p')).toEqual(['Maria Souza']);
      expect(await names('222.222')).toEqual(['João Lima']);
      expect(await names('2222')).toEqual(['João Lima']);
      expect(await names('maria 1')).toEqual([]);
      expect(await names('%')).toEqual([]);
      expect(await names('   ')).toEqual(['João Lima', 'Maria Souza']);
    });

    it('marca quem tem anamnese; paginação e query inválida', async () => {
      await db.getRepository(Anamnesis).save(db.getRepository(Anamnesis).create({ ...toColumns(), companyId: w.companyA.id, patientId: w.patientA1.id }));
      const res = await list().expect(200);
      expect(res.body.data.map((p: Patient & { hasAnamnesis: boolean }) => [p.name, p.hasAnamnesis])).toEqual([['João Lima', false], ['Maria Souza', true]]);
      expect((await list('?pageSize=1&page=2').expect(200)).body.data[0].name).toBe('Maria Souza');
      expect(Object.keys((await list('?pageSize=0&companyId=x').expect(400)).body.fields).sort()).toEqual(['companyId', 'pageSize']);
    });
  });

  describe('cadastro (D20: feito pela recepção/admin)', () => {
    it('o dentista não cadastra pacientes: a rota não existe', async () => {
      expect((await http().post('/api/v1/patients').set(auth(tokenA)).send(newPatient()).expect(404)).body.code).toBe('NOT_FOUND');
      expect(await db.getRepository(Patient).countBy({ cpf: '33333333333' })).toBe(0);
    });

    it('paciente cadastrado pelo admin aparece para o dentista, sem anamnese e com o nascimento certo (sem fuso)', async () => {
      const admin = await login(w.adminA.email);
      const { email, cpf, name, phone, birthDate } = newPatient();
      const res = await http()
        .post('/api/v1/users')
        .set(auth(admin))
        .send({ role: 'client', name, email, cpf, phone, birthDate, password: PASSWORD })
        .expect(201);
      const patientId = res.body.user.client.patientId as string;
      const seen = await http().get(`/api/v1/patients/${patientId}`).set(auth(tokenA)).expect(200);
      expect(seen.body).toMatchObject({ name: 'Marina Oliveira', cpf: '33333333333', phone: '11900000000', birthDate: '1990-04-18', hasAnamnesis: false });
      expect((await readAnamnesis(patientId).expect(404)).body.code).toBe('ANAMNESIS_NOT_FOUND');
      // o dentista registra a anamnese na primeira consulta
      await putAnamnesis(patientId, anamnesis()).expect(200);
      expect((await http().get(`/api/v1/patients/${patientId}`).set(auth(tokenA)).expect(200)).body.hasAnamnesis).toBe(true);
    });
  });

  describe('dados do paciente', () => {
    it('qualquer dentista da clínica vê; de outra clínica, inexistente ou id inválido: 404', async () => {
      const res = await http().get(`/api/v1/patients/${w.patientA1.id}`).set(auth(tokenA2)).expect(200);
      expect(res.body).toMatchObject({ id: w.patientA1.id, cpf: '11111111111', hasAnamnesis: false });
      await http().get(`/api/v1/patients/${w.patientB1.id}`).set(auth(tokenA)).expect(404);
      await http().get(`/api/v1/patients/${w.patientA1.id}`).set(auth(tokenB)).expect(404);
      await http().get('/api/v1/patients/abc').set(auth(tokenA)).expect(404);
    });
  });

  describe('anamnese', () => {
    it('ainda não registrada: 404 ANAMNESIS_NOT_FOUND; paciente de outra clínica: 404 NOT_FOUND', async () => {
      expect((await readAnamnesis(w.patientA2.id).expect(404)).body.code).toBe('ANAMNESIS_NOT_FOUND');
      expect((await readAnamnesis(w.patientB1.id).expect(404)).body.code).toBe('NOT_FOUND');
    });

    it('leitura devolve a forma do front, com autor; cada leitura fica na auditoria (D10)', async () => {
      await putAnamnesis(w.patientA2.id, anamnesis()).expect(200);
      const patient = { id: w.patientA2.id };
      const res = await readAnamnesis(patient.id, tokenA2).expect(200);
      expect(res.body).toMatchObject({
        patientId: patient.id,
        medicalTreatment: { active: false, details: null },
        medications: { uses: true, details: 'Losartana 50 mg' },
        allergies: { has: true, details: 'Penicilina' },
        conditions: ['hypertension'],
        pregnancy: 'no',
        smoking: 'former',
        lastDentalVisit: '6to12',
        filledBy: { id: w.dentistA.id, name: 'Dentista A' },
      });
      await readAnamnesis(patient.id, tokenA2).expect(200);
      expect(await db.getRepository(AuditLog).count({ where: { action: 'anamnesis.read', entityId: patient.id, userId: w.dentistA2.id } })).toBe(2);
    });

    it('registrar a primeira (paciente criado pelo admin): autor = quem registrou', async () => {
      const res = await putAnamnesis(w.patientA2.id, anamnesis(), tokenA2).expect(200);
      expect(res.body.filledBy).toEqual({ id: w.dentistA2.id, name: 'Dentista A2' });
      expect(await db.getRepository(AuditLog).count({ where: { action: 'anamnesis.create', entityId: w.patientA2.id } })).toBe(1);
    });

    it('atualizar substitui o conteúdo, mantém o autor e a data de registro; auditado', async () => {
      await putAnamnesis(w.patientA2.id, anamnesis()).expect(200);
      const patient = { id: w.patientA2.id };
      const before = (await readAnamnesis(patient.id).expect(200)).body;
      const res = await putAnamnesis(patient.id, { ...anamnesis(), allergies: { has: false, details: 'x' }, symptoms: [], notes: 'Prefere manhã' }, tokenA2).expect(200);
      expect(res.body).toMatchObject({ allergies: { has: false, details: null }, symptoms: [], notes: 'Prefere manhã', filledBy: { id: w.dentistA.id } });
      expect(res.body.createdAt).toBe(before.createdAt);
      expect(await db.getRepository(Anamnesis).countBy({ patientId: patient.id })).toBe(1);
      expect(await db.getRepository(AuditLog).count({ where: { action: 'anamnesis.update', entityId: patient.id, userId: w.dentistA2.id } })).toBe(1);
    });

    it('dentista de outra clínica não lê nem grava (404) e nada muda', async () => {
      await putAnamnesis(w.patientA2.id, anamnesis(), tokenB).expect(404);
      expect(await db.getRepository(Anamnesis).countBy({ patientId: w.patientA2.id })).toBe(0);
    });

    it('primeiro registro simultâneo por dois dentistas: os dois respondem 200 e fica uma anamnese', async () => {
      const results = await Promise.all([putAnamnesis(w.patientA2.id, anamnesis()), putAnamnesis(w.patientA2.id, anamnesis(), tokenA2)]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect(await db.getRepository(Anamnesis).countBy({ patientId: w.patientA2.id })).toBe(1);
    });

    it('perguntas críticas sem padrão "Não"; "Sim" exige detalhes; "Não" descarta detalhes (R5)', async () => {
      const blank = await putAnamnesis(w.patientA2.id, { conditions: [], symptoms: [] }).expect(400);
      expect(blank.body.fields).toEqual({
        chiefComplaint: 'Informe a queixa principal ou o motivo da consulta.',
        medicalTreatment: 'Informe se o paciente está em tratamento médico.',
        medications: 'Informe se o paciente usa medicamentos.',
        allergies: 'Informe se o paciente tem alergias.',
        pregnancy: 'Informe se o paciente está gestante ou lactante.',
        smoking: 'Informe o hábito de fumar.',
      });
      const noDetails = await putAnamnesis(w.patientA2.id, {
        ...anamnesis(),
        medicalTreatment: { active: true },
        medications: { uses: true, details: '  ' },
        allergies: { has: 'sim' },
      }).expect(400);
      expect(noDetails.body.fields).toEqual({
        'medicalTreatment.details': 'Descreva o tratamento médico.',
        'medications.details': 'Liste os medicamentos em uso.',
        'allergies.has': 'Informe se o paciente tem alergias.',
      });
      const saved = await putAnamnesis(w.patientA2.id, anamnesis()).expect(200);
      expect(saved.body).toMatchObject({
        chiefComplaint: 'Sensibilidade ao tomar bebidas geladas.',
        medicalTreatment: { active: false, details: null },
        otherConditions: null,
        flossing: null,
      });
    });

    it('opções fora da lista, repetidas, textos longos e campos desconhecidos são recusados', async () => {
      const res = await putAnamnesis(w.patientA2.id, {
        ...anamnesis(),
        conditions: ['cancer'],
        symptoms: ['sensitivity', 'sensitivity'],
        smoking: 'sometimes',
        brushing: '5',
        notes: 'x'.repeat(1001),
        risk: 'high',
        companyId: w.companyB.id,
      }).expect(400);
      expect(Object.keys(res.body.fields).sort()).toEqual(['brushing', 'companyId', 'conditions', 'notes', 'risk', 'smoking', 'symptoms']);
    });
  });
});

function toColumns() {
  return {
    chiefComplaint: 'Rotina',
    medicalTreatment: false,
    conditions: [],
    usesMedications: false,
    hasAllergies: false,
    pregnancy: 'na' as Anamnesis['pregnancy'],
    smoking: 'no' as Anamnesis['smoking'],
    symptoms: [],
  };
}
