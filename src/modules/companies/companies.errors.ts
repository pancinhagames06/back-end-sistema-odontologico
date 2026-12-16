import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/filters/app.exception';

export const companyCnpjTaken = () =>
  new AppException(HttpStatus.CONFLICT, 'COMPANY_CNPJ_TAKEN', 'Já existe uma clínica cadastrada com este CNPJ.', {
    'company.cnpj': 'Já existe uma clínica cadastrada com este CNPJ.',
  });

export const adminEmailTaken = () =>
  new AppException(HttpStatus.CONFLICT, 'USER_EMAIL_TAKEN', 'Este e-mail já está em uso.', {
    'admin.email': 'Este e-mail já está em uso.',
  });
