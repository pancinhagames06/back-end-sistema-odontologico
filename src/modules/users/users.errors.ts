import { HttpStatus } from '@nestjs/common';
import { AppException, ValidationException } from '../../common/filters/app.exception';

export const userEmailTaken = () =>
  new AppException(HttpStatus.CONFLICT, 'USER_EMAIL_TAKEN', 'Este e-mail já está cadastrado.', {
    email: 'Este e-mail já está cadastrado.',
  });

export const patientCpfTaken = () =>
  new AppException(HttpStatus.CONFLICT, 'PATIENT_CPF_TAKEN', 'Este CPF já está cadastrado nesta clínica.', {
    cpf: 'Este CPF já está cadastrado nesta clínica.',
  });

export const patientHasAccount = () =>
  new AppException(HttpStatus.CONFLICT, 'PATIENT_HAS_ACCOUNT', 'Este paciente já tem uma conta de acesso.', {
    cpf: 'Este paciente já tem uma conta de acesso.',
  });

export const cannotDeactivateSelf = () =>
  new AppException(HttpStatus.CONFLICT, 'CANNOT_DEACTIVATE_SELF', 'Você não pode desativar a própria conta.');

export const clientAccountShared = () =>
  new AppException(
    HttpStatus.CONFLICT,
    'CLIENT_ACCOUNT_SHARED',
    'Esta conta também é usada por outra clínica. Nome, e-mail e status só podem ser alterados pelo próprio cliente.',
  );

/** D19: só o próprio paciente altera os dados pessoais, pela conta dele. */
export const clientDataSelfOnly = () =>
  new AppException(
    HttpStatus.CONFLICT,
    'CLIENT_DATA_SELF_ONLY',
    'Os dados pessoais do cliente só podem ser alterados pelo próprio paciente, na conta dele.',
  );

export const fieldNotForRole = (fields: string[]) =>
  new ValidationException(Object.fromEntries(fields.map((field) => [field, 'Campo não se aplica a este cargo.'])));

export const userNotFound = () => new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Usuário não encontrado.');
