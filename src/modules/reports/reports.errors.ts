import { HttpStatus } from '@nestjs/common';
import { AppException, ValidationException } from '../../common/filters/app.exception';

export const reportNotFound = () => new AppException(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Relatório não encontrado.');

/** R7: só o autor edita e muda o compartilhamento. */
export const notAuthor = () =>
  new AppException(HttpStatus.FORBIDDEN, 'REPORT_NOT_AUTHOR', 'Somente o dentista responsável pode alterar este relatório.');

export const reportPatientNotFound = () => new ValidationException({ patientId: 'Paciente não encontrado na sua clínica.' });

/** R10/R17: procedimento de outro paciente, de outra clínica, inexistente ou concluído. */
export const invalidProcedure = () =>
  new ValidationException({ procedureId: 'Escolha um procedimento em andamento deste paciente.' });
