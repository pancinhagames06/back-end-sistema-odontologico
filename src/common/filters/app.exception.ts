import { HttpException, HttpStatus } from '@nestjs/common';

/** Erro de negócio com código estável e, opcionalmente, mensagens por campo. */
export class AppException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super({ code, message, fields }, status);
  }
}

export class ValidationException extends AppException {
  constructor(fields: Record<string, string>) {
    super(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Alguns campos precisam de atenção.', fields);
  }
}
