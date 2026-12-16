import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../modules/users/entities/user.entity';

export const ROLES_KEY = 'roles';

/** Perfis que podem usar a rota (ou o controller). Sem @Roles: qualquer usuário autenticado. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
