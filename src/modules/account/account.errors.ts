import { HttpStatus } from '@nestjs/common';
import { AppException, ValidationException } from '../../common/filters/app.exception';

// 400, e não 401: o front trata 401 como sessão encerrada.
export const wrongPassword = () =>
  new AppException(HttpStatus.BAD_REQUEST, 'INVALID_PASSWORD', 'Senha incorreta.', { password: 'Senha incorreta.' });

export const newEmailTaken = () =>
  new AppException(HttpStatus.CONFLICT, 'USER_EMAIL_TAKEN', 'Este e-mail já está em uso.', {
    newEmail: 'Este e-mail já está em uso.',
  });

export const sameEmail = () => new ValidationException({ newEmail: 'Informe um e-mail diferente do atual.' });

export const personalDataNotFound = () =>
  new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Cadastro de paciente não encontrado para esta conta.');
