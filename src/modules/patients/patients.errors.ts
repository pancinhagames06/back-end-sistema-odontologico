import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/filters/app.exception';

export const patientNotFound = () => new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Paciente não encontrado.');

export const anamnesisNotFound = () =>
  new AppException(
    HttpStatus.NOT_FOUND,
    'ANAMNESIS_NOT_FOUND',
    'A anamnese deste paciente ainda não foi registrada nesta clínica.',
  );
