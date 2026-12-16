import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../../modules/users/entities/user.entity';
import { RequestContextStore } from '../tenancy/request-context';
import { RolesGuard } from './roles.guard';

const executionContext = {
  getHandler: () => () => undefined,
  getClass: () => class {},
} as unknown as ExecutionContext;

function guardWith(roles: UserRole[] | undefined) {
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(roles) } as unknown as Reflector;
  return new RolesGuard(reflector);
}

const ctx = (role: UserRole) => ({ userId: 'u', role, companyId: role === UserRole.Client ? null : 'c', patientIds: [] });

describe('RolesGuard', () => {
  it('sem @Roles: libera qualquer autenticado', () => {
    expect(guardWith(undefined).canActivate(executionContext)).toBe(true);
  });

  it('perfil permitido passa; outro perfil recebe FORBIDDEN_ROLE', () => {
    const guard = guardWith([UserRole.Admin]);
    RequestContextStore.run(ctx(UserRole.Admin), () => expect(guard.canActivate(executionContext)).toBe(true));
    RequestContextStore.run(ctx(UserRole.Dentist), () =>
      expect(() => guard.canActivate(executionContext)).toThrow(expect.objectContaining({ code: 'FORBIDDEN_ROLE' })),
    );
  });

  it('sem contexto (não autenticado) nunca passa em rota com perfil', () => {
    expect(() => guardWith([UserRole.Admin]).canActivate(executionContext)).toThrow(
      expect.objectContaining({ code: 'FORBIDDEN_ROLE' }),
    );
  });
});
