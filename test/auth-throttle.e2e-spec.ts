import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './utils/test-app';

describe('Limite de tentativas de login por IP', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    process.env.LOGIN_THROTTLE_LIMIT = '3';
    ({ app } = await createTestApp());
  });
  afterAll(async () => {
    process.env.LOGIN_THROTTLE_LIMIT = '1000';
    await app.close();
  });

  it('bloqueia com 429 depois do limite', async () => {
    const attempt = () => request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: 'a@b.test', password: 'x' });
    for (let i = 0; i < 3; i += 1) await attempt().expect(401);
    const res = await attempt().expect(429);
    expect(res.body.code).toBe('TOO_MANY_REQUESTS');
  });
});
