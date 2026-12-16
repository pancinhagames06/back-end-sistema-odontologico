import { ValidationError } from 'class-validator';
import { flattenValidationErrors } from './validation-exception.factory';

const err = (property: string, constraints?: Record<string, string>, children: ValidationError[] = []): ValidationError =>
  Object.assign(new ValidationError(), { property, constraints, children });

describe('flattenValidationErrors', () => {
  it('gera caminhos com ponto e uma mensagem por campo', () => {
    const fields = flattenValidationErrors([
      err('company', undefined, [err('cnpj', { isCnpj: 'CNPJ inválido.' })]),
      err('admin', undefined, [err('password', { minLength: 'Curta.', matches: 'Sem número.' })]),
    ]);
    expect(fields).toEqual({ 'company.cnpj': 'CNPJ inválido.', 'admin.password': 'Curta.' });
  });

  it('traduz campos fora do contrato', () => {
    expect(flattenValidationErrors([err('companyId', { whitelistValidation: 'property companyId should not exist' })]))
      .toEqual({ companyId: 'Campo não permitido.' });
  });
});
