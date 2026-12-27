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

export const wrongCurrentPassword = () =>
  new AppException(HttpStatus.BAD_REQUEST, 'INVALID_PASSWORD', 'Senha atual incorreta.', { currentPassword: 'Senha atual incorreta.' });

export const samePassword = () => new ValidationException({ newPassword: 'A nova senha deve ser diferente da atual.' });

// Mensagens iguais às do front (Configurações › Perfil).
export const photoRequired = () =>
  new AppException(HttpStatus.BAD_REQUEST, 'PHOTO_FILE_REQUIRED', 'Escolha uma imagem.', { file: 'Escolha uma imagem.' });

export const photoInvalid = () =>
  new AppException(HttpStatus.BAD_REQUEST, 'PHOTO_FILE_INVALID', 'Envie uma imagem JPG, PNG ou WebP.', {
    file: 'Envie uma imagem JPG, PNG ou WebP.',
  });

export const photoTooLarge = () =>
  new AppException(HttpStatus.PAYLOAD_TOO_LARGE, 'PHOTO_FILE_TOO_LARGE', 'A imagem deve ter no máximo 5 MB.', {
    file: 'A imagem deve ter no máximo 5 MB.',
  });

export const photoNotFound = () => new AppException(HttpStatus.NOT_FOUND, 'PHOTO_NOT_FOUND', 'Sem foto de perfil.');
