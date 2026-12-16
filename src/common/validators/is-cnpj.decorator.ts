import { registerDecorator, ValidationOptions } from 'class-validator';
import { isValidCnpj } from './cnpj';

/** Valida CNPJ numérico ou alfanumérico (com ou sem máscara). Use com @Transform(normalizeCnpj) para guardar sem máscara. */
export function IsCnpj(options?: ValidationOptions): PropertyDecorator {
  return (object, propertyName) => {
    registerDecorator({
      name: 'isCnpj',
      target: object.constructor,
      propertyName: propertyName as string,
      options: { message: 'CNPJ inválido. Confira os números e os dígitos verificadores.', ...options },
      validator: { validate: (value: unknown) => isValidCnpj(value) },
    });
  };
}
