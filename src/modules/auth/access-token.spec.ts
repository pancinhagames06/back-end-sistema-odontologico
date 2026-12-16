import { durationToSeconds, parseAccessToken } from './access-token';

const USER = '0b6f2c1e-6d0a-4a51-9a5e-3f1d2c4b5a69';
const COMPANY = '9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f';
const SID = '3c2b1a09-8f7e-4d6c-9b5a-4f3e2d1c0b0a';

describe('parseAccessToken', () => {
  it.each([
    [{ sub: USER, role: 'admin', cid: COMPANY, sid: SID }],
    [{ sub: USER, role: 'dentist', cid: COMPANY, sid: SID, iat: 1, exp: 2 }],
    [{ sub: USER, role: 'client', sid: SID }],
  ])('aceita %j', (payload) => {
    expect(parseAccessToken(payload)).toMatchObject({ sub: USER, role: payload.role });
  });

  it.each([
    [null],
    ['texto'],
    [{ role: 'admin', cid: COMPANY, sid: SID }],
    [{ sub: 'abc', role: 'admin', cid: COMPANY, sid: SID }],
    [{ sub: USER, role: 'superadmin', cid: COMPANY, sid: SID }],
    [{ sub: USER, role: 'admin', sid: SID }],
    [{ sub: USER, role: 'dentist', cid: 'clinic-01', sid: SID }],
    [{ sub: USER, role: 'client', cid: COMPANY, sid: SID }],
    [{ sub: 123, role: 'admin', cid: COMPANY, sid: SID }],
    [{ sub: USER, role: 'admin', cid: COMPANY }],
    [{ sub: USER, role: 'admin', cid: COMPANY, sid: 'sessao-1' }],
  ])('recusa %j', (payload) => {
    expect(parseAccessToken(payload)).toBeNull();
  });

  it('devolve só os claims conhecidos', () => {
    expect(parseAccessToken({ sub: USER, role: 'admin', cid: COMPANY, sid: SID, email: 'x@y.z' })).toEqual({
      sub: USER,
      role: 'admin',
      cid: COMPANY,
      sid: SID,
    });
  });
});

describe('durationToSeconds', () => {
  it.each([
    ['30s', 30],
    ['15m', 900],
    ['8h', 28800],
    ['1d', 86400],
  ])('%s -> %i', (input, seconds) => {
    expect(durationToSeconds(input)).toBe(seconds);
  });

  it('recusa formato inválido', () => {
    expect(() => durationToSeconds('8 horas')).toThrow();
  });
});
