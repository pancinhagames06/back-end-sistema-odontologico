import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/filters/app.exception';

export const procedureNotFound = () =>
  new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Procedimento não encontrado.');

/** R16: só o dentista responsável edita, conclui e reabre. */
export const notResponsible = () =>
  new AppException(
    HttpStatus.FORBIDDEN,
    'PROCEDURE_NOT_RESPONSIBLE',
    'Somente o dentista responsável pode alterar este procedimento.',
  );

export const procedurePatientNotFound = () =>
  new AppException(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Alguns campos precisam de atenção.', {
    patientId: 'Paciente não encontrado na sua clínica.',
  });
