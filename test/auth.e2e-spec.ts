import type { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PasswordHasher } from '../src/common/security/password-hasher.service';
import { AuditLog } from '../src/modules/audit/entities/audit-log.entity';
import { Company, CompanyStatus } from '../src/modules/companies/entities/company.entity';
import { UserCompany } from '../src/modules/users/entities/user-company.entity';
import { User, UserRole, UserStatus } from '../src/modules/users/entities/user.entity';
import { seedWorld, truncateAllTables, type World } from './utils/fixtures';
import { ProbeController } from './utils/probe.controller';
import { createTestApp } from './utils/test-app';

const PASSWORD = 'senhaForte123';

describe('Autenticação e autorização', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let w: World;
  let jwt: JwtService;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    ({ app, dataSource: db } = await createTestApp({ controllers: [ProbeController] }));
    jwt = app.get(JwtService);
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

  const login = (email: string, password = PASSWORD) => http().post('/api/v1/auth/login').send({ email, password });
  const tokenOf = async (user: User) => (await login(user.email).expect(200)).body.accessToken as string;
  const me = (token?: string, raw?: string) => {
    const req = http().get('/api/v1/auth/me');
    if (raw !== undefined) return req.set('Authorization', raw);
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  const decode = (token: string) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as Record<string, unknown>;
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  /** Id de uma sessão real do usuário (para forjar tokens que só falham pelo motivo testado). */
  const sidOf = async (user: User) => decode(await tokenOf(user)).sid as string;

  describe('login', () => {
    it('devolve o token e o usuário; o token tem só os claims necessários', async () => {
      const res = await login(w.adminA.email).expect(200);
      expect(res.body).toMatchObject({
        tokenType: 'Bearer',
        expiresIn: 900,
        user: {
          id: w.adminA.id,
          name: 'Admin A',
          email: w.adminA.email,
          role: 'admin',
          company: { id: w.companyA.id, tradeName: 'Clínica A', cnpj: '00000000000191', cnpjFormatted: '00.000.000/0001-91' },
        },
      });
      const claims = decode(res.body.accessToken);
      expect(Object.keys(claims).sort()).toEqual(['cid', 'exp', 'iat', 'role', 'sid', 'sub']);
      expect(claims).toMatchObject({ sub: w.adminA.id, role: 'admin', cid: w.companyA.id });
      expect(Number(claims.exp) - Number(claims.iat)).toBe(900);
      expect(JSON.stringify(res.body)).not.toMatch(/password|hash|senhaForte/i);

      const [log] = await db.getRepository(AuditLog).find({ where: { action: 'auth.login' } });
      expect(log).toMatchObject({ userId: w.adminA.id, companyId: w.companyA.id });
    });

    it('e-mail sem diferenciar maiúsculas e espaços', async () => {
      await login(`  ${w.dentistA.email.toUpperCase()} `).expect(200);
    });

    it('e-mail inexistente e senha errada têm exatamente a mesma resposta', async () => {
      const wrongPassword = await login(w.dentistA.email, 'outraSenha1').expect(401);
      const unknownEmail = await login('ninguem@teste.test').expect(401);
      const strip = (b: Record<string, unknown>) => ({ ...b, timestamp: undefined });
      expect(strip(wrongPassword.body)).toEqual(strip(unknownEmail.body));
      expect(wrongPassword.body).toMatchObject({ code: 'INVALID_CREDENTIALS', message: 'E-mail ou senha incorretos.' });
      expect(await db.getRepository(AuditLog).count({ where: { action: 'auth.login_failed' } })).toBe(2);
    });

    it('conta desativada: só é informada com a senha certa', async () => {
      await login(w.inactiveDentistA.email, 'errada123').expect(401);
      const res = await login(w.inactiveDentistA.email).expect(403);
      expect(res.body.code).toBe('ACCOUNT_INACTIVE');
    });

    it('clínica desativada: equipe não entra', async () => {
      await db.getRepository(Company).update({ id: w.companyA.id }, { status: CompanyStatus.Inactive });
      const res = await login(w.dentistA.email).expect(403);
      expect(res.body.code).toBe('ACCESS_UNAVAILABLE');
    });

    it('cliente entra sem clínica no token', async () => {
      const res = await login(w.client.email).expect(200);
      expect(res.body.user).toMatchObject({ role: 'client', company: null });
      expect(decode(res.body.accessToken).cid).toBeUndefined();
    });

    it('valida o corpo', async () => {
      const res = await http().post('/api/v1/auth/login').send({ email: 'x' }).expect(400);
      expect(Object.keys(res.body.fields).sort()).toEqual(['email', 'password']);
    });
  });

  describe('rotas protegidas (/auth/me)', () => {
    it('com token válido: dados do usuário e da clínica', async () => {
      const res = await me(await tokenOf(w.dentistA)).expect(200);
      expect(res.body).toMatchObject({ id: w.dentistA.id, role: 'dentist', company: { id: w.companyA.id } });
    });

    it('sem token: 401 TOKEN_MISSING com WWW-Authenticate', async () => {
      const res = await me().expect(401);
      expect(res.body.code).toBe('TOKEN_MISSING');
      expect(res.headers['www-authenticate']).toBe('Bearer');
    });

    it.each(['Token abc', 'Bearer', 'Bearer a.b', 'bearer x.y.z extra', 'Basic dXNlcjpwYXNz'])(
      'cabeçalho malformado "%s": 401',
      async (header) => {
        const res = await me(undefined, header).expect(401);
        expect(res.body.code).toBe('TOKEN_MISSING');
      },
    );

    it('assinatura com outro segredo: 401 TOKEN_INVALID', async () => {
      const forged = new JwtService({ secret: 'outro_segredo_outro_segredo_outro_123' }).sign({
        sub: w.adminA.id,
        role: 'admin',
        cid: w.companyA.id,
        sid: await sidOf(w.adminA),
      });
      expect((await me(forged).expect(401)).body.code).toBe('TOKEN_INVALID');
    });

    it('token expirado: 401 TOKEN_EXPIRED', async () => {
      const expired = new JwtService({ secret: process.env.JWT_SECRET }).sign({
        sub: w.adminA.id,
        role: 'admin',
        cid: w.companyA.id,
        exp: Math.floor(Date.now() / 1000) - 5,
      });
      expect((await me(expired).expect(401)).body.code).toBe('TOKEN_EXPIRED');
    });

    it('alg "none" e algoritmo diferente de HS256: 401', async () => {
      const claims = { sub: w.adminA.id, role: 'admin', cid: w.companyA.id, sid: await sidOf(w.adminA) };
      const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.x`;
      const hs512 = new JwtService({ secret: process.env.JWT_SECRET }).sign(claims, { algorithm: 'HS512' });
      expect((await me(none).expect(401)).body.code).toBe('TOKEN_INVALID');
      expect((await me(hs512).expect(401)).body.code).toBe('TOKEN_INVALID');
    });

    it.each([
      ['dentista sem clínica no token', (x: World) => ({ sub: x.dentistA.id, role: 'dentist' })],
      ['cliente com clínica no token', (x: World) => ({ sub: x.client.id, role: 'client', cid: x.companyA.id })],
      ['sub que não é UUID', (x: World) => ({ sub: 'admin', role: 'admin', cid: x.companyA.id })],
      ['perfil desconhecido', (x: World) => ({ sub: x.adminA.id, role: 'root', cid: x.companyA.id })],
      ['sem sessão (sid)', (x: World) => ({ sub: x.adminA.id, role: 'admin', cid: x.companyA.id, sid: undefined })],
    ])('assinatura certa, claims inválidos (%s): 401 TOKEN_INVALID', async (_label, build) => {
      const sid = await sidOf(w.adminA);
      const token = jwt.sign(JSON.parse(JSON.stringify({ sid, ...build(w) })) as object);
      expect((await me(token).expect(401)).body.code).toBe('TOKEN_INVALID');
    });

    it('token com clínica sem vínculo (forjado com o segredo real): 401 SESSION_INVALID', async () => {
      const token = jwt.sign({ sub: w.dentistA.id, role: 'dentist', cid: w.companyB.id, sid: await sidOf(w.dentistA) });
      expect((await me(token).expect(401)).body.code).toBe('SESSION_INVALID');
    });

    it('sid de sessão de outro usuário (forjado com o segredo real): 401 SESSION_INVALID', async () => {
      const token = jwt.sign({ sub: w.adminA.id, role: 'admin', cid: w.companyA.id, sid: await sidOf(w.dentistA) });
      expect((await me(token).expect(401)).body.code).toBe('SESSION_INVALID');
    });

    it('usuário desativado depois do login perde o acesso na hora', async () => {
      const token = await tokenOf(w.dentistA);
      await me(token).expect(200);
      await db.getRepository(User).update({ id: w.dentistA.id }, { status: UserStatus.Inactive });
      expect((await me(token).expect(401)).body.code).toBe('SESSION_INVALID');
    });

    it('vínculo com a clínica removido depois do login: 401', async () => {
      const token = await tokenOf(w.dentistA2);
      await db.getRepository(UserCompany).delete({ userId: w.dentistA2.id });
      expect((await me(token).expect(401)).body.code).toBe('SESSION_INVALID');
    });

    it('perfil alterado no banco depois do login: 401', async () => {
      const token = await tokenOf(w.dentistA);
      await db.getRepository(User).update({ id: w.dentistA.id }, { role: UserRole.Admin });
      expect((await me(token).expect(401)).body.code).toBe('SESSION_INVALID');
    });
  });

  describe('rotas públicas', () => {
    it('funcionam sem token e ignoram token inválido', async () => {
      await http().get('/api/v1/health').expect(200);
      await http().get('/api/v1/health').set('Authorization', 'Bearer lixo.lixo.lixo').expect(200);
      await http().post('/api/v1/companies').send({}).expect(400); // validação, não 401
    });
  });

  describe('perfis (@Roles)', () => {
    it('rota só de admin', async () => {
      await http().get('/api/v1/__probe/admin-only').set('Authorization', `Bearer ${await tokenOf(w.adminA)}`).expect(200);
      for (const user of [w.dentistA, w.client]) {
        const res = await http().get('/api/v1/__probe/admin-only').set('Authorization', `Bearer ${await tokenOf(user)}`).expect(403);
        expect(res.body.code).toBe('FORBIDDEN_ROLE');
      }
    });

    it('rota da equipe (admin e dentista): cliente recebe 403', async () => {
      await http().get('/api/v1/__probe/staff').set('Authorization', `Bearer ${await tokenOf(w.dentistA)}`).expect(200);
      await http().get('/api/v1/__probe/staff').set('Authorization', `Bearer ${await tokenOf(w.client)}`).expect(403);
    });

    it('sem token, a rota com perfil responde 401 (autenticação vem antes do perfil)', async () => {
      await http().get('/api/v1/__probe/admin-only').expect(401);
    });
  });

  describe('contexto por requisição HTTP', () => {
    it('requisições simultâneas de clínicas diferentes não se misturam', async () => {
      const [tokenA, tokenB] = await Promise.all([tokenOf(w.dentistA), tokenOf(w.dentistB)]);
      const calls = Array.from({ length: 30 }, (_, i) => {
        const fromA = i % 2 === 0;
        return http()
          .get(`/api/v1/__probe/context?delay=${Math.floor(Math.random() * 20)}`)
          .set('Authorization', `Bearer ${fromA ? tokenA : tokenB}`)
          .expect(200)
          .then((res) => ({ fromA, body: res.body as { userId: string; companyId: string; patientCompanies: string[] } }));
      });
      for (const { fromA, body } of await Promise.all(calls)) {
        const company = fromA ? w.companyA.id : w.companyB.id;
        expect(body.userId).toBe(fromA ? w.dentistA.id : w.dentistB.id);
        expect(body.companyId).toBe(company);
        expect(body.patientCompanies).toEqual([company]);
      }
    });
  });
});
