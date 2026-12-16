import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/filters/app.exception';

// Mesma resposta para e-mail inexistente e senha errada (não revela quais e-mails existem).
export const invalidCredentials = () =>
  new AppException(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');

// Só é informado depois que a senha confere (mensagem já usada pelo front).
export const accountInactive = () =>
  new AppException(
    HttpStatus.FORBIDDEN,
    'ACCOUNT_INACTIVE',
    'Esta conta está desativada. Procure o administrador da sua clínica.',
  );

// Senha certa, mas sem clínica ativa vinculada (ex.: clínica desativada).
export const accessUnavailable = () =>
  new AppException(
    HttpStatus.FORBIDDEN,
    'ACCESS_UNAVAILABLE',
    'Seu acesso não está disponível no momento. Procure o administrador da sua clínica.',
  );

export const tokenMissing = () => new AppException(HttpStatus.UNAUTHORIZED, 'TOKEN_MISSING', 'Faça login para continuar.');
export const tokenExpired = () => new AppException(HttpStatus.UNAUTHORIZED, 'TOKEN_EXPIRED', 'Sua sessão expirou. Entre novamente.');
export const tokenInvalid = () => new AppException(HttpStatus.UNAUTHORIZED, 'TOKEN_INVALID', 'Sessão inválida. Entre novamente.');

export const refreshMissing = () =>
  new AppException(HttpStatus.UNAUTHORIZED, 'REFRESH_MISSING', 'Sessão não encontrada. Entre novamente.');
export const refreshInvalid = () =>
  new AppException(HttpStatus.UNAUTHORIZED, 'REFRESH_INVALID', 'Sessão inválida. Entre novamente.');
export const refreshExpired = () =>
  new AppException(HttpStatus.UNAUTHORIZED, 'REFRESH_EXPIRED', 'Sua sessão expirou. Entre novamente.');

export const resetTokenInvalid = () =>
  new AppException(
    HttpStatus.BAD_REQUEST,
    'RESET_TOKEN_INVALID',
    'Este link de redefinição é inválido ou expirou. Peça um novo.',
  );

export const forbiddenRole = () =>
  new AppException(HttpStatus.FORBIDDEN, 'FORBIDDEN_ROLE', 'Você não tem permissão para esta ação.');
