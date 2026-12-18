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

  it('campo ausente: a mensagem de "informe" vence a de tamanho, em qualquer ordem', () => {
    const fields = flattenValidationErrors([
      err('name', { maxLength: 'No máximo 120.', isNotEmpty: 'Informe o nome.', isString: 'Informe o nome (texto).' }),
      err('title', { maxLength: 'No máximo 120.', isNotEmpty: 'Informe o título.' }),
      err('password', { matches: 'Sem número.', minLength: 'Curta.' }),
      err('anamnesis', { nestedValidation: 'objeto', isDefined: 'Preencha a anamnese.' }),
    ]);
    expect(fields).toEqual({
      name: 'Informe o nome (texto).',
      title: 'Informe o título.',
      password: 'Curta.',
      anamnesis: 'Preencha a anamnese.',
    });
  });

  it('sem regra prioritária: vale o decorator escrito mais acima (último executado)', () => {
    expect(flattenValidationErrors([err('email', { maxLength: 'Longo.', isEmail: 'E-mail inválido.' })])).toEqual({
      email: 'E-mail inválido.',
    });
  });

  it('traduz campos fora do contrato', () => {
    expect(flattenValidationErrors([err('companyId', { whitelistValidation: 'property companyId should not exist' })]))
      .toEqual({ companyId: 'Campo não permitido.' });
  });
});
