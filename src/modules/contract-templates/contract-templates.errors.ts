import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/filters/app.exception';

// Mensagens iguais às do front (validateContractFile).
export const fileRequired = () =>
  new AppException(HttpStatus.BAD_REQUEST, 'CONTRACT_FILE_REQUIRED', 'Escolha um arquivo PDF.', { file: 'Escolha um arquivo PDF.' });

export const fileNotPdf = () =>
  new AppException(HttpStatus.BAD_REQUEST, 'CONTRACT_FILE_INVALID', 'Envie o contrato em formato PDF.', { file: 'Envie o contrato em formato PDF.' });

export const fileEmpty = () =>
  new AppException(HttpStatus.BAD_REQUEST, 'CONTRACT_FILE_INVALID', 'O arquivo está vazio.', { file: 'O arquivo está vazio.' });

export const fileTooLarge = () =>
  new AppException(HttpStatus.PAYLOAD_TOO_LARGE, 'CONTRACT_FILE_TOO_LARGE', 'O PDF deve ter no máximo 10 MB.', {
    file: 'O PDF deve ter no máximo 10 MB.',
  });

export const templateNotFound = () =>
  new AppException(HttpStatus.NOT_FOUND, 'CONTRACT_TEMPLATE_NOT_FOUND', 'Você ainda não enviou um contrato padrão.');
