import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { RequestContextStore } from '../tenancy/request-context';
import { forbiddenRole } from '../../modules/auth/auth.errors';
import type { UserRole } from '../../modules/users/entities/user.entity';

/** Guard GLOBAL (depois do JwtAuthGuard): aplica @Roles(...). Sem @Roles, qualquer usuário autenticado passa. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!roles || roles.length === 0) return true;
    const ctx = RequestContextStore.get();
    if (!ctx || !roles.includes(ctx.role)) throw forbiddenRole();
    return true;
  }
}
