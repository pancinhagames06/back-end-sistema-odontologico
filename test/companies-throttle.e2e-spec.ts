import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './utils/test-app';

describe('Limite de cadastros por IP', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    process.env.SIGNUP_THROTTLE_LIMIT = '2';
    ({ app } = await createTestApp());
  });
  afterAll(async () => {
    process.env.SIGNUP_THROTTLE_LIMIT = '1000';
    await app.close();
  });

  it('bloqueia com 429 depois do limite, no formato padrão', async () => {
    const post = () => request(app.getHttpServer()).post('/api/v1/companies').send({});
    await post().expect(400);
    await post().expect(400);
    const res = await post().expect(429);
    expect(res.body).toMatchObject({ statusCode: 429, code: 'TOO_MANY_REQUESTS' });
  });
});
