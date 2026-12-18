import { ValidationError } from '@nestjs/common';
import { ValidationException } from './app.exception';

/**
 * Qual mensagem mostrar quando um campo falha em mais de uma regra. Primeiro o que diz "falta/está errado o tipo"
 * (ex.: "Informe o nome."), depois "está vazio", depois "curto demais". Sem nenhuma dessas, vale o decorator escrito
 * mais acima no DTO: o class-validator executa os decorators empilhados de baixo para cima, então ele é o último.
 */
const PRIORITY = ['whitelistValidation', 'isDefined', 'isString', 'isBoolean', 'isArray', 'isNotEmpty', 'minLength'];

function pickMessage(constraints: Record<string, string>): string {
  if (constraints.whitelistValidation) return 'Campo não permitido.';
  const key = PRIORITY.find((name) => name in constraints);
  if (key) return constraints[key];
  const messages = Object.values(constraints);
  return messages[messages.length - 1];
}

/** Converte os erros do class-validator em { "company.cnpj": "CNPJ inválido." } (uma mensagem por campo). */
export function flattenValidationErrors(errors: ValidationError[], parent = ''): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const error of errors) {
    const path = parent ? `${parent}.${error.property}` : error.property;
    if (error.constraints && Object.keys(error.constraints).length > 0) fields[path] = pickMessage(error.constraints);
    if (error.children?.length) Object.assign(fields, flattenValidationErrors(error.children, path));
  }
  return fields;
}

export const validationExceptionFactory = (errors: ValidationError[]) =>
  new ValidationException(flattenValidationErrors(errors));
