import { applyDecorators } from '@nestjs/common';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Mesma política do front-end: mínimo de 8 caracteres, com letras e números. */
export const PASSWORD_MIN_LENGTH = 8;
// Argon2 aceita senhas longas, mas um teto evita abuso de CPU com payloads enormes.
export const PASSWORD_MAX_LENGTH = 128;

export function IsStrongPassword(): PropertyDecorator {
  return applyDecorators(
    IsString({ message: 'Informe a senha.' }),
    MinLength(PASSWORD_MIN_LENGTH, { message: `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.` }),
    MaxLength(PASSWORD_MAX_LENGTH, { message: `A senha deve ter no máximo ${PASSWORD_MAX_LENGTH} caracteres.` }),
    Matches(/\p{L}/u, { message: 'A senha deve conter pelo menos uma letra.' }),
    Matches(/[0-9]/, { message: 'A senha deve conter pelo menos um número.' }),
  );
}
