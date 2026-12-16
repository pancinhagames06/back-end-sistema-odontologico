import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { QueryFailedError } from 'typeorm';
import type { Request, Response } from 'express';
import { ApiErrorBody } from '../interfaces/api-error.interface';
import { AppException } from './app.exception';

const DEFAULT_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'TOO_MANY_REQUESTS',
};

const DEFAULT_MESSAGES: Record<number, string> = {
  400: 'Requisição inválida.',
  401: 'Sessão inválida ou expirada. Entre novamente.',
  403: 'Você não tem permissão para esta ação.',
  404: 'Recurso não encontrado.',
  409: 'Conflito com um registro existente.',
  413: 'O conteúdo enviado é grande demais.',
  429: 'Muitas tentativas. Aguarde um pouco e tente de novo.',
  500: 'Ocorreu um erro inesperado. Tente novamente.',
};

/**
 * Tratamento centralizado de erros: toda resposta de erro sai no formato ApiErrorBody.
 * Erros inesperados viram 500 com mensagem genérica; o detalhe vai só para o log do servidor
 * (sem corpo da requisição, para não registrar senhas ou dados de saúde).
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpException');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = DEFAULT_MESSAGES[500];
    let fields: Record<string, string> | undefined;

    if (exception instanceof AppException) {
      status = exception.getStatus();
      code = exception.code;
      message = exception.message;
      fields = exception.fields;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = DEFAULT_CODES[status] ?? `HTTP_${status}`;
      // Mensagens padrão do framework (em inglês) são trocadas pelas nossas.
      message = exception instanceof ThrottlerException ? DEFAULT_MESSAGES[429] : DEFAULT_MESSAGES[status] ?? message;
      // Corpo JSON malformado ou grande demais.
      const type = (exception.cause as { type?: string } | undefined)?.type;
      if (type === 'entity.parse.failed') message = 'O corpo da requisição não é um JSON válido.';
    } else if (isBodyParserError(exception)) {
      status = exception.status;
      code = DEFAULT_CODES[status] ?? 'BAD_REQUEST';
      message = exception.type === 'entity.too.large' ? DEFAULT_MESSAGES[413] : 'O corpo da requisição não é um JSON válido.';
    } else if (exception instanceof QueryFailedError) {
      // A mensagem do MySQL pode conter valores (ex.: "Duplicate entry '…CPF…'"): registra só código e constraint.
      const driver = exception.driverError as { code?: string; sqlMessage?: string } | undefined;
      const constraint = /(?:key|CONSTRAINT) [`']([\w.]+)[`']/.exec(driver?.sqlMessage ?? '')?.[1];
      this.logger.error(`${request.method} ${request.path} -> QueryFailedError ${driver?.code ?? '?'}${constraint ? ` (${constraint})` : ''}`);
    } else {
      const err = exception as Error;
      this.logger.error(`${request.method} ${request.path} -> ${err?.name ?? 'Error'}: ${err?.message ?? String(exception)}`, err?.stack);
    }

    const body: ApiErrorBody = {
      statusCode: status,
      code,
      message,
      ...(fields ? { fields } : {}),
      path: request.path,
      timestamp: new Date().toISOString(),
    };
    // RFC 6750: 401 informa o esquema de autenticação esperado.
    if (status === HttpStatus.UNAUTHORIZED) response.setHeader('WWW-Authenticate', 'Bearer');
    response.status(status).json(body);
  }
}

function isBodyParserError(e: unknown): e is { status: number; type: string } {
  return typeof e === 'object' && e !== null && 'type' in e && 'status' in e && typeof (e as { status: unknown }).status === 'number';
}
