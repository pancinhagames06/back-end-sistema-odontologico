import { Logger, type ArgumentsHost } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { HttpExceptionFilter } from './http-exception.filter';

function host() {
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  const req = { method: 'POST', path: '/api/v1/patients' };
  const h = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as unknown as ArgumentsHost;
  return { h, res };
}

describe('HttpExceptionFilter', () => {
  it('erro de banco: resposta genérica e log só com código e constraint (sem valores como CPF)', () => {
    const spy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const sqlMessage = "Duplicate entry 'c1-11111111111' for key 'patients.uq_patients_company_cpf'";
    const error = new QueryFailedError(
      'INSERT INTO patients (cpf) VALUES (?)',
      ['11111111111'],
      Object.assign(new Error(sqlMessage), { code: 'ER_DUP_ENTRY', sqlMessage }),
    );
    const { h, res } = host();

    new HttpExceptionFilter().catch(error, h);

    expect(res.status).toHaveBeenCalledWith(500);
    const body = res.json.mock.calls[0][0];
    expect(body).toMatchObject({ statusCode: 500, code: 'INTERNAL_ERROR' });
    expect(JSON.stringify(body)).not.toContain('11111111111');
    const logged = spy.mock.calls.flat().join(' ');
    expect(logged).toContain('ER_DUP_ENTRY');
    expect(logged).toContain('patients.uq_patients_company_cpf');
    expect(logged).not.toContain('11111111111');
    spy.mockRestore();
  });
});
