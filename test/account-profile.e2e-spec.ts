import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { AuthSession } from '../src/modules/auth/entities/auth-session.entity';
import { Patient } from '../src/modules/patients/entities/patient.entity';
import { User } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';
const STORAGE = resolve(process.cwd(), process.env.STORAGE_DIR ?? './storage-test');
const storedPhotos = () => (existsSync(`${STORAGE}/photos`) ? readdirSync(`${STORAGE}/photos`) : []);

// Imagens mínimas: só a assinatura importa para a validação.
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('resto-png')]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('resto-jpg')]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 0, 0, 0]), Buffer.from('WEBPVP8 resto')]);

describe('Minha conta: perfil, senha e foto (etapa da conta)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    expect(STORAGE).toMatch(/test/); // nunca apaga a pasta de desenvolvimento
    ({ app, dataSource: db } = await createTestApp());
  });
  afterAll(async () => {
    await app.close();
    rmSync(STORAGE, { recursive: true, force: true });
  });
  beforeEach(async () => {
    rmSync(STORAGE, { recursive: true, force: true });
    await truncateAllTables(db);
    w = await seedWorld(db);
    const hash = await app.get(PasswordHasher).hash(PASSWORD);
    await db.createQueryBuilder().update(User).set({ passwordHash: hash }).where('id IS NOT NULL').execute();
  });

  async function login(email: string, password = PASSWORD): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ email, password }).expect(200);
    return res.body.accessToken as string;
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const upload = (token: string, data: Buffer, field = 'file', type = 'image/png') =>
    http().put('/api/v1/me/photo').set(auth(token)).attach(field, data, { filename: 'foto.png', contentType: type });

  describe('nome (PATCH /me/profile)', () => {
    it('qualquer perfil troca o próprio nome; audita só quando muda', async () => {
      for (const email of [w.adminA.email, w.dentistA.email]) {
        const token = await login(email);
        const res = await http().patch('/api/v1/me/profile').set(auth(token)).send({ name: '  Nome Novo  ' }).expect(200);
        expect(res.body).toEqual({ name: 'Nome Novo', email, photoUpdatedAt: null });
        await http().patch('/api/v1/me/profile').set(auth(token)).send({ name: 'Nome Novo' }).expect(200);
      }
      expect(await db.getRepository(AuditLog).countBy({ action: 'account.profile_update' })).toBe(2);
      expect((await http().get('/api/v1/auth/me').set(auth(await login(w.dentistA.email))).expect(200)).body.name).toBe('Nome Novo');
    });

    it('paciente: o nome vai também para os cadastros das duas clínicas (D19)', async () => {
      await http().patch('/api/v1/me/profile').set(auth(await login(w.client.email))).send({ name: 'Maria S. Souza' }).expect(200);
      for (const id of [w.patientA1.id, w.patientB1.id]) {
        expect((await db.getRepository(Patient).findOneByOrFail({ id })).name).toBe('Maria S. Souza');
      }
    });

    it('validação: vazio, longo, outros campos recusados', async () => {
      const token = await login(w.dentistA.email);
      const empty = await http().patch('/api/v1/me/profile').set(auth(token)).send({ name: '  ' }).expect(400);
      expect(empty.body.fields).toEqual({ name: 'Informe o seu nome.' });
      await http().patch('/api/v1/me/profile').set(auth(token)).send({ name: 'x'.repeat(121) }).expect(400);
      const extra = await http().patch('/api/v1/me/profile').set(auth(token)).send({ name: 'Ok', role: 'admin', email: 'a@b.test' }).expect(400);
      expect(extra.body.fields).toEqual({ role: 'Campo não permitido.', email: 'Campo não permitido.' });
    });
  });

  describe('senha (PATCH /me/password)', () => {
    it('troca a senha: senha antiga para de entrar, as OUTRAS sessões caem e a atual continua', async () => {
      const other = await login(w.dentistA.email);
      const current = await login(w.dentistA.email);
      await http()
        .patch('/api/v1/me/password')
        .set(auth(current))
        .send({ currentPassword: PASSWORD, newPassword: 'outraSenha456' })
        .expect(204);

      await http().get('/api/v1/auth/me').set(auth(current)).expect(200);
      await http().get('/api/v1/auth/me').set(auth(other)).expect(401);
      await http().post('/api/v1/auth/login').send({ email: w.dentistA.email, password: PASSWORD }).expect(401);
      await login(w.dentistA.email, 'outraSenha456');
      const revoked = await db.getRepository(AuthSession).countBy({ userId: w.dentistA.id, revokedReason: 'password_change' });
      expect(revoked).toBe(1);
      const log = await db.getRepository(AuditLog).findOneByOrFail({ action: 'account.password_change' });
      expect(JSON.stringify(log)).not.toContain('outraSenha456');
    });

    it('senha atual errada: 400 no campo currentPassword (não 401) e nada muda', async () => {
      const token = await login(w.client.email);
      const res = await http()
        .patch('/api/v1/me/password')
        .set(auth(token))
        .send({ currentPassword: 'errada123', newPassword: 'outraSenha456' })
        .expect(400);
      expect(res.body).toMatchObject({ code: 'INVALID_PASSWORD', fields: { currentPassword: 'Senha atual incorreta.' } });
      await login(w.client.email);
    });

    it('nova senha fraca ou igual à atual é recusada', async () => {
      const token = await login(w.adminA.email);
      const weak = await http().patch('/api/v1/me/password').set(auth(token)).send({ currentPassword: PASSWORD, newPassword: 'curta1' }).expect(400);
      expect(Object.keys(weak.body.fields as object)).toEqual(['newPassword']);
      await http().patch('/api/v1/me/password').set(auth(token)).send({ currentPassword: PASSWORD, newPassword: 'somenteletras' }).expect(400);
      const same = await http().patch('/api/v1/me/password').set(auth(token)).send({ currentPassword: PASSWORD, newPassword: PASSWORD }).expect(400);
      expect(same.body.fields).toEqual({ newPassword: 'A nova senha deve ser diferente da atual.' });
      const missing = await http().patch('/api/v1/me/password').set(auth(token)).send({}).expect(400);
      expect(Object.keys(missing.body.fields as object).sort()).toEqual(['currentPassword', 'newPassword']);
    });

    it('sem token: 401', async () => {
      await http().patch('/api/v1/me/password').send({ currentPassword: PASSWORD, newPassword: 'outraSenha456' }).expect(401);
    });
  });

  describe('foto (PUT/GET/DELETE /me/photo)', () => {
    it('envia, lê com o tipo detectado, aparece no /auth/me e na lista do admin; trocar apaga a antiga', async () => {
      const token = await login(w.dentistA.email);
      const res = await upload(token, PNG).expect(200);
      expect(res.body.photoUpdatedAt).toEqual(expect.any(String));
      expect(storedPhotos()).toHaveLength(1);

      const photo = await http().get('/api/v1/me/photo').set(auth(token)).buffer(true).parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      }).expect(200);
      expect(photo.headers['content-type']).toBe('image/png');
      expect(photo.headers['x-content-type-options']).toBe('nosniff');
      expect(Buffer.compare(photo.body as Buffer, PNG)).toBe(0);

      const me = await http().get('/api/v1/auth/me').set(auth(token)).expect(200);
      expect(me.body.photoUpdatedAt).toBe(res.body.photoUpdatedAt);

      await upload(token, JPG, 'file', 'image/jpeg').expect(200);
      expect(storedPhotos()).toHaveLength(1);
      expect(storedPhotos()[0]).toMatch(/\.jpg$/);
      expect((await http().get('/api/v1/me/photo').set(auth(token)).expect(200)).headers['content-type']).toBe('image/jpeg');

      const admin = await login(w.adminA.email);
      const listed = await http().get('/api/v1/users?role=dentist').set(auth(admin)).expect(200);
      const dentist = listed.body.data.find((u: { id: string }) => u.id === w.dentistA.id);
      expect(dentist.photoUpdatedAt).toEqual(expect.any(String));
      expect(await db.getRepository(AuditLog).countBy({ action: 'account.photo_update' })).toBe(2);
    });

    it('WebP aceito; a chave do arquivo nunca sai na API', async () => {
      const token = await login(w.client.email);
      const res = await upload(token, WEBP, 'file', 'image/webp').expect(200);
      expect(JSON.stringify(res.body)).not.toContain('photos/');
      expect((await http().get('/api/v1/me/photo').set(auth(token)).expect(200)).headers['content-type']).toBe('image/webp');
    });

    it('recusa: sem arquivo, campo errado, não-imagem (mesmo dizendo ser PNG), vazio e acima de 5 MB — sem deixar arquivo', async () => {
      const token = await login(w.adminA.email);
      const none = await http().put('/api/v1/me/photo').set(auth(token)).expect(400);
      expect(none.body.code).toBe('PHOTO_FILE_REQUIRED');
      expect((await upload(token, PNG, 'foto').expect(400)).body.code).toBe('PHOTO_FILE_REQUIRED');
      const fake = await upload(token, Buffer.from('<svg onload=alert(1)>'), 'file', 'image/png').expect(400);
      expect(fake.body).toMatchObject({ code: 'PHOTO_FILE_INVALID', fields: { file: 'Envie uma imagem JPG, PNG ou WebP.' } });
      expect((await upload(token, Buffer.alloc(0)).expect(400)).body.code).toBe('PHOTO_FILE_REQUIRED');
      const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
      expect((await upload(token, big).expect(413)).body.code).toBe('PHOTO_FILE_TOO_LARGE');
      expect(storedPhotos()).toHaveLength(0);
    });

    it('remove: apaga o arquivo; GET depois → 404; remover de novo → 204', async () => {
      const token = await login(w.dentistA.email);
      await upload(token, PNG).expect(200);
      await http().delete('/api/v1/me/photo').set(auth(token)).expect(204);
      expect(storedPhotos()).toHaveLength(0);
      expect((await http().get('/api/v1/me/photo').set(auth(token)).expect(404)).body.code).toBe('PHOTO_NOT_FOUND');
      await http().delete('/api/v1/me/photo').set(auth(token)).expect(204);
      expect((await http().get('/api/v1/auth/me').set(auth(token)).expect(200)).body.photoUpdatedAt).toBeNull();
      expect(await db.getRepository(AuditLog).countBy({ action: 'account.photo_remove' })).toBe(1);
    });

    it('admin vê a foto de quem é da clínica dele; de outra clínica → 404; dentista não usa a rota', async () => {
      await upload(await login(w.dentistA.email), PNG).expect(200);
      await upload(await login(w.dentistB.email), PNG).expect(200);
      const admin = await login(w.adminA.email);
      await http().get(`/api/v1/users/${w.dentistA.id}/photo`).set(auth(admin)).expect(200);
      await http().get(`/api/v1/users/${w.dentistB.id}/photo`).set(auth(admin)).expect(404);
      await http().get(`/api/v1/users/${w.dentistA2.id}/photo`).set(auth(admin)).expect(404); // sem foto
      await http().get(`/api/v1/users/${w.dentistA.id}/photo`).set(auth(await login(w.dentistA2.email))).expect(403);
    });
  });
});
