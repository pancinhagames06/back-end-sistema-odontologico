import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { RequestContextStore } from './request-context';

/** Abre um escopo de contexto isolado para cada requisição HTTP (AsyncLocalStorage). */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(_req: Request, _res: Response, next: NextFunction): void {
    RequestContextStore.enter(next);
  }
}
