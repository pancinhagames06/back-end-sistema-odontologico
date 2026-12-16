import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { hashToken } from '../src/common/security/opaque-token';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { PasswordResetService } from '../src/modules/auth/password-reset.service';
import { PasswordResetToken } from '../src/modules/auth/entities/password-reset-token.entity';
import { User } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import type { MailCapture } from './utils/mail-capture';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';
const NEW_PASSWORD = 'outraSenha456';

describe('Recuperação de senha por e-mail', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let mail: MailCapture;
  let w: World;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, dataSource: db, mail } = await createTestApp());
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await truncateAllTables(db);
    mail.clear();
    w = await seedWorld(db);
    const hash = await app.get(PasswordHasher).hash(PASSWORD);
    await db.createQueryBuilder().update(User).set({ passwordHash: hash }).where('id IS NOT NULL').execute();
  });

  const settle = () => app.get(PasswordResetService).settle();
  const forgot = async (email: string) => {
    const res = await http().post('/api/v1/auth/forgot-password').send({ email }).expect(202);
    await settle();
    return res;
  };
  const tokenFromMail = (index = mail.sent.length - 1) => {
    const match = /redefinir-senha\?token=([A-Za-z0-9_-]{43})/.exec(mail.sent[index].text);
    return match![1];
  };
  const reset = (token: string, password = NEW_PASSWORD) =>
    http().post('/api/v1/auth/reset-password').send({ token, password });
  const login = (email: string, password: string) => http().post('/api/v1/auth/login').send({ email, password });

  it('envia o e-mail com o link do front; o banco guarda só o hash', async () => {
    await forgot(w.dentistA.email);
    expect(mail.sent).toHaveLength(1);
    const [message] = mail.sent;
    expect(message.to).toBe(w.dentistA.email);
    expect(message.subject).toMatch(/Redefinição de senha/);
    expect(message.text).toContain('http://localhost:5173/redefinir-senha?token=');
    expect(message.text).toContain('30 minutos');
    expect(message.html).toContain('Criar nova senha');

    const token = tokenFromMail();
    const [record] = await db.getRepository(PasswordResetToken).find();
    expect(record.tokenHash).toBe(hashToken(token));
    expect(Math.abs(record.expiresAt.getTime() - (Date.now() + 30 * 60_000))).toBeLessThan(60_000);
  });

  it('mesma resposta para e-mail existente, inexistente e conta desativada; só a conta ativa recebe', async () => {
    const a = await forgot(w.adminA.email);
    const b = await forgot('nao@existe.test');
    const c = await forgot(w.inactiveDentistA.email);
    expect(a.body).toEqual(b.body);
    expect(b.body).toEqual(c.body);
    expect(mail.sent.map((m) => m.to)).toEqual([w.adminA.email]);
  });

  it('falha no SMTP não aparece para quem pediu e o log não tem o e-mail', async () => {
    // Captura o log de erro esperado (não polui a saída do teste) para conferir o conteúdo.
    const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      mail.failNext = new Error('SMTP fora do ar');
      const res = await forgot(w.adminA.email);
      expect(res.status).toBe(202);
      expect(mail.sent).toHaveLength(0);
      expect(logError).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(logError.mock.calls);
      expect(logged).toContain('SMTP fora do ar');
      expect(logged).not.toContain(w.adminA.email);
    } finally {
      logError.mockRestore();
    }
  });

  it('fluxo completo: senha nova vale, antiga não; todas as sessões caem; fica auditado', async () => {
    const before = await login(w.dentistA.email, PASSWORD).expect(200);
    await forgot(w.dentistA.email);
    const res = await reset(tokenFromMail()).expect(200);
    expect(res.body.message).toMatch(/Senha redefinida/);

    await login(w.dentistA.email, PASSWORD).expect(401);
    await login(w.dentistA.email, NEW_PASSWORD).expect(200);
    const meRes = await http().get('/api/v1/auth/me').set('Authorization', `Bearer ${before.body.accessToken}`).expect(401);
    expect(meRes.body.code).toBe('SESSION_INVALID');
    expect(await db.getRepository(AuditLog).count({ where: { action: 'auth.password_reset', userId: w.dentistA.id } })).toBe(1);
  });

  it('link de uso único', async () => {
    await forgot(w.dentistA.email);
    const token = tokenFromMail();
    await reset(token).expect(200);
    const again = await reset(token, 'terceiraSenha789').expect(400);
    expect(again.body).toMatchObject({
      code: 'RESET_TOKEN_INVALID',
      message: 'Este link de redefinição é inválido ou expirou. Peça um novo.',
    });
  });

  it('link vencido: 400 RESET_TOKEN_INVALID e a senha não muda', async () => {
    await forgot(w.dentistA.email);
    const token = tokenFromMail();
    await db.getRepository(PasswordResetToken).update({ tokenHash: hashToken(token) }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await reset(token).expect(400)).body.code).toBe('RESET_TOKEN_INVALID');
    await login(w.dentistA.email, PASSWORD).expect(200);
  });

  it('pedido novo invalida o link anterior', async () => {
    await forgot(w.dentistA.email);
    const first = tokenFromMail();
    await forgot(w.dentistA.email);
    const second = tokenFromMail();
    expect((await reset(first).expect(400)).body.code).toBe('RESET_TOKEN_INVALID');
    await reset(second).expect(200);
  });

  it('no máximo 3 e-mails por conta por hora', async () => {
    for (let i = 0; i < 5; i++) await forgot(w.adminA.email);
    expect(mail.sent).toHaveLength(3);
  });

  it('senha fora da política e token malformado: 400 de validação, sem gastar o link', async () => {
    await forgot(w.dentistA.email);
    const token = tokenFromMail();
    const weak = await reset(token, 'curta').expect(400);
    expect(weak.body.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(weak.body.fields)).toEqual(['password']);
    const bad = await reset('abc').expect(400);
    expect(Object.keys(bad.body.fields)).toEqual(['token']);
    expect((await reset('A'.repeat(43)).expect(400)).body.code).toBe('RESET_TOKEN_INVALID');
    await reset(token).expect(200);
  });

  it('conta desativada depois do pedido: link não funciona', async () => {
    await forgot(w.dentistA.email);
    const token = tokenFromMail();
    await db.getRepository(User).update({ id: w.dentistA.id }, { status: 'inactive' as User['status'] });
    expect((await reset(token).expect(400)).body.code).toBe('RESET_TOKEN_INVALID');
  });
});
