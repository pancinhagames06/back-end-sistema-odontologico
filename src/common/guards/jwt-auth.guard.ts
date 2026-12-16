import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { RequestContextStore } from '../tenancy/request-context';
import { sessionInvalid, TenantContextResolver } from '../tenancy/tenant-context.resolver';
import { parseAccessToken } from '../../modules/auth/access-token';
import { tokenExpired, tokenInvalid, tokenMissing } from '../../modules/auth/auth.errors';
import { SessionsService } from '../../modules/auth/sessions.service';

const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/;

/**
 * Guard GLOBAL: toda rota exige token, exceto as marcadas com @Public().
 * 1. Lê "Authorization: Bearer <jwt>";
 * 2. verifica assinatura (só HS256), validade e forma dos claims;
 * 3. confere que a sessão do token (claim "sid") não foi encerrada (logout, troca de senha, roubo detectado);
 * 4. monta o contexto consultando o banco (usuário ativo, vínculo com a clínica do token, clínica ativa);
 * 5. confere que o perfil do token ainda é o do banco;
 * 6. grava o contexto da requisição (AsyncLocalStorage), usado pelos repositórios com escopo de clínica.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly resolver: TenantContextResolver,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const token = BEARER.exec(request.headers.authorization ?? '')?.[1];
    if (!token) throw tokenMissing();

    let payload: unknown;
    try {
      payload = await this.jwt.verifyAsync<object>(token);
    } catch (error) {
      if ((error as { name?: string }).name === 'TokenExpiredError') throw tokenExpired();
      throw tokenInvalid();
    }

    const claims = parseAccessToken(payload);
    if (!claims) throw tokenInvalid();

    if (!(await this.sessions.isActive(claims.sid, claims.sub, claims.cid ?? null))) throw sessionInvalid();

    const ctx = await this.resolver.resolve(claims.sub, claims.cid ?? null);
    if (ctx.role !== claims.role) throw sessionInvalid(); // perfil mudou depois do login

    RequestContextStore.set({ ...ctx, sessionId: claims.sid });
    return true;
  }
}
