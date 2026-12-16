import { ValidationError } from '@nestjs/common';
import { ValidationException } from './app.exception';

/** Converte os erros do class-validator em { "company.cnpj": "CNPJ inválido." } (uma mensagem por campo). */
export function flattenValidationErrors(errors: ValidationError[], parent = ''): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const error of errors) {
    const path = parent ? `${parent}.${error.property}` : error.property;
    if (error.constraints) {
      // whitelist/forbidNonWhitelisted: campo que não existe no contrato.
      const messages = Object.entries(error.constraints);
      const nonWhitelisted = messages.find(([key]) => key === 'whitelistValidation');
      fields[path] = nonWhitelisted ? 'Campo não permitido.' : messages[0][1];
    }
    if (error.children?.length) Object.assign(fields, flattenValidationErrors(error.children, path));
  }
  return fields;
}

export const validationExceptionFactory = (errors: ValidationError[]) =>
  new ValidationException(flattenValidationErrors(errors));
