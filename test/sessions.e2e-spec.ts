import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { hashToken } from '../src/common/security/opaque-token';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { AuthRefreshToken } from '../src/modules/auth/entities/auth-refresh-token.entity';
import { AuthSession } from '../src/modules/auth/entities/auth-session.entity';
import { Company, CompanyStatus } from '../src/modules/companies/entities/company.entity';
import { User, UserStatus } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';
const COOKIE = 'odonto_refresh';

/** Extrai o cookie de refresh do Set-Cookie (valor + atributos). */
function refreshCookie(res: request.Response): { value: string; raw: string } | null {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  const raw = header?.find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return null;
  return { value: decodeURIComponent(raw.slice(COOKIE.length + 1).split(';')[0]), raw };
}

describe('Sessões: refresh token em cookie', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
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
  });

  const login = async (user: User) => {
    const res = await http().post('/api/v1/auth/login').send({ email: user.email, password: PASSWORD }).expect(200);
    return { access: res.body.accessToken as string, refresh: refreshCookie(res)!.value, res };
  };
  const refresh = (value?: string) => {
    const req = http().post('/api/v1/auth/refresh');
    return value === undefined ? req : req.set('Cookie', `${COOKIE}=${value}`);
  };
  const me = (access: string) => http().get('/api/v1/auth/me').set('Authorization', `Bearer ${access}`);
  const decode = (token: string) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as Record<string, unknown>;

  it('login grava o cookie httpOnly, SameSite=Strict, restrito a /api/v1/auth; o refresh não vai no corpo', async () => {
    const { res, refresh: value } = await login(w.adminA);
    const { raw } = refreshCookie(res)!;
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Strict/i);
    expect(raw).toMatch(/Path=\/api\/v1\/auth(;|$)/);
    expect(raw).not.toMatch(/Secure/i); // fora de produção (COOKIE_SECURE padrão false)
    const expires = new Date(/Expires=([^;]+)/i.exec(raw)![1]).getTime();
    expect(Math.abs(expires - (Date.now() + 7 * 86_400_000))).toBeLessThan(60_000);
    expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(JSON.stringify(res.body)).not.toContain(value);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('o banco guarda só o hash do refresh token', async () => {
    const { refresh: value, access } = await login(w.adminA);
    const [token] = await db.getRepository(AuthRefreshToken).find();
    expect(token.tokenHash).toBe(hashToken(value));
    expect(token.tokenHash).not.toContain(value);
    const session = await db.getRepository(AuthSession).findOneByOrFail({ id: decode(access).sid as string });
    expect(session).toMatchObject({ userId: w.adminA.id, companyId: w.companyA.id, revokedAt: null });
  });

  it('refresh: novo access token na mesma sessão e cookie trocado (rotação)', async () => {
    const first = await login(w.dentistA);
    const res = await refresh(first.refresh).expect(200);
    const next = refreshCookie(res)!.value;
    expect(next).not.toBe(first.refresh);
    expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: 900, user: { id: w.dentistA.id } });
    expect(decode(res.body.accessToken).sid).toBe(decode(first.access).sid);
    await me(res.body.accessToken).expect(200);
    await refresh(next).expect(200); // o novo funciona
  });

  it('sem cookie: 401 REFRESH_MISSING; cookie lixo: 401 REFRESH_INVALID e cookie apagado', async () => {
    expect((await refresh().expect(401)).body.code).toBe('REFRESH_MISSING');
    const res = await refresh('lixo').expect(401);
    expect(res.body.code).toBe('REFRESH_INVALID');
    expect(refreshCookie(res)!.raw).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await refresh('A'.repeat(43)).expect(401)).body.code).toBe('REFRESH_INVALID');
  });

  it('token antigo dentro da tolerância (duas abas): 401 sem derrubar a sessão', async () => {
    const first = await login(w.dentistA);
    const next = refreshCookie(await refresh(first.refresh).expect(200))!.value;
    expect((await refresh(first.refresh).expect(401)).body.code).toBe('REFRESH_INVALID');
    await refresh(next).expect(200);
    await me(first.access).expect(200);
  });

  it('token antigo fora da tolerância (provável roubo): a sessão inteira cai e fica auditado', async () => {
    const first = await login(w.dentistA);
    const next = refreshCookie(await refresh(first.refresh).expect(200))!.value;
    await db
      .getRepository(AuthRefreshToken)
      .update({ tokenHash: hashToken(first.refresh) }, { rotatedAt: new Date(Date.now() - 60_000) });

    expect((await refresh(first.refresh).expect(401)).body.code).toBe('REFRESH_INVALID');
    expect((await refresh(next).expect(401)).body.code).toBe('REFRESH_INVALID'); // o "legítimo" também cai
    expect((await me(first.access).expect(401)).body.code).toBe('SESSION_INVALID');

    const session = await db.getRepository(AuthSession).findOneByOrFail({ id: decode(first.access).sid as string });
    expect(session.revokedReason).toBe('reuse_detected');
    expect(await db.getRepository(AuditLog).count({ where: { action: 'auth.refresh_reuse', userId: w.dentistA.id } })).toBe(1);
  });

  it('refresh token vencido: 401 REFRESH_EXPIRED', async () => {
    const { refresh: value } = await login(w.adminA);
    await db.getRepository(AuthRefreshToken).update({ tokenHash: hashToken(value) }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await refresh(value).expect(401)).body.code).toBe('REFRESH_EXPIRED');
  });

  it('teto absoluto da sessão vencido: refresh e access token param de valer', async () => {
    const { refresh: value, access } = await login(w.adminA);
    await db.getRepository(AuthSession).update({ id: decode(access).sid as string }, { absoluteExpiresAt: new Date(Date.now() - 1000) });
    expect((await me(access).expect(401)).body.code).toBe('SESSION_INVALID');
    expect((await refresh(value).expect(401)).body.code).toBe('REFRESH_EXPIRED');
  });

  it('o refresh token novo nunca passa do teto absoluto da sessão', async () => {
    const { refresh: value, access } = await login(w.adminA);
    const limit = new Date(Date.now() + 2 * 86_400_000);
    await db.getRepository(AuthSession).update({ id: decode(access).sid as string }, { absoluteExpiresAt: limit });
    await refresh(value).expect(200);
    const tokens = await db.getRepository(AuthRefreshToken).find({ order: { createdAt: 'DESC' } });
    expect(tokens[0].expiresAt.getTime()).toBeLessThanOrEqual(limit.getTime());
  });

  it.each([
    ['usuário desativado', (x: World) => db.getRepository(User).update({ id: x.dentistA.id }, { status: UserStatus.Inactive })],
    ['clínica desativada', (x: World) => db.getRepository(Company).update({ id: x.companyA.id }, { status: CompanyStatus.Inactive })],
  ])('%s: refresh recusado e sessão encerrada', async (_label, change) => {
    const { refresh: value, access } = await login(w.dentistA);
    await change(w);
    expect((await refresh(value).expect(401)).body.code).toBe('REFRESH_INVALID');
    const session = await db.getRepository(AuthSession).findOneByOrFail({ id: decode(access).sid as string });
    expect(session.revokedReason).toBe('access_lost');
  });

  it('logout: access token da sessão morre na hora, cookie apagado; repetir não dá erro', async () => {
    const { refresh: value, access } = await login(w.dentistA);
    const other = await login(w.dentistA); // outro aparelho continua logado
    const res = await http().post('/api/v1/auth/logout').set('Cookie', `${COOKIE}=${value}`).expect(204);
    expect(refreshCookie(res)!.raw).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect((await me(access).expect(401)).body.code).toBe('SESSION_INVALID');
    expect((await refresh(value).expect(401)).body.code).toBe('REFRESH_INVALID');
    await me(other.access).expect(200);
    await http().post('/api/v1/auth/logout').set('Cookie', `${COOKIE}=${value}`).expect(204);
    await http().post('/api/v1/auth/logout').expect(204);
    expect(await db.getRepository(AuditLog).count({ where: { action: 'auth.logout' } })).toBe(1);
  });

  it('logout-all: derruba todas as sessões do usuário, não as de outros; exige login', async () => {
    const a = await login(w.dentistA);
    const b = await login(w.dentistA);
    const otherUser = await login(w.adminA);
    await http().post('/api/v1/auth/logout-all').expect(401);
    await http().post('/api/v1/auth/logout-all').set('Authorization', `Bearer ${a.access}`).expect(204);
    await me(a.access).expect(401);
    await me(b.access).expect(401);
    await refresh(b.refresh).expect(401);
    await me(otherUser.access).expect(200);
  });

  it('CORS: libera credenciais só para a origem configurada', async () => {
    const ok = await http()
      .options('/api/v1/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .expect(204);
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const evil = await http()
      .options('/api/v1/auth/refresh')
      .set('Origin', 'https://site-malicioso.test')
      .set('Access-Control-Request-Method', 'POST');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });
});
