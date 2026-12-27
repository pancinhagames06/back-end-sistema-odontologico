import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import type { AppConfig } from '../../config/configuration';
import { PasswordHasher } from '../../common/security/password-hasher.service';
import type { RequestContext } from '../../common/tenancy/request-context';
import { TenantContextResolver } from '../../common/tenancy/tenant-context.resolver';
import { formatCnpj } from '../../common/validators/cnpj';
import { AuditService } from '../audit/audit.service';
import { Company } from '../companies/entities/company.entity';
import { User, UserStatus } from '../users/entities/user.entity';
import { durationToSeconds, type AccessTokenClaims } from './access-token';
import { accessUnavailable, accountInactive, invalidCredentials, refreshInvalid } from './auth.errors';
import type { AuthUserDto, LoginResponseDto } from './dto/auth-response.dto';
import type { LoginDto } from './dto/login.dto';
import { SessionsService, type ClientInfo, type IssuedSession } from './sessions.service';

/** Resultado do login/refresh: o corpo da resposta + o refresh token, que o controller põe no cookie. */
export interface AuthResult {
  body: LoginResponseDto;
  refresh: IssuedSession;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly passwordHasher: PasswordHasher,
    private readonly resolver: TenantContextResolver,
    private readonly jwt: JwtService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  async login(dto: LoginDto, client: ClientInfo): Promise<AuthResult> {
    const user = await this.dataSource.getRepository(User).findOne({
      where: { email: dto.email },
      select: { id: true, role: true, status: true, passwordHash: true },
    });

    // Sempre confere uma senha (inclusive quando o e-mail não existe), para o tempo não revelar nada.
    const passwordOk = await this.passwordHasher.verifyOrDummy(user?.passwordHash, dto.password);
    if (!user || !passwordOk) {
      await this.audit.record({ action: 'auth.login_failed', entityType: 'user', entityId: user?.id ?? null, ip: client.ip, userId: null, companyId: null });
      throw invalidCredentials();
    }
    if (user.status !== UserStatus.Active) throw accountInactive();

    let context: RequestContext;
    try {
      context = await this.resolver.resolve(user.id);
    } catch {
      throw accessUnavailable(); // ex.: clínica desativada ou sem vínculo
    }

    const refresh = await this.sessions.create(user.id, context.companyId, client);
    await this.audit.record({ action: 'auth.login', entityType: 'session', entityId: refresh.session.id, ip: client.ip, userId: user.id, companyId: context.companyId });
    this.logger.log(`Login: ${user.id}`);
    return { body: await this.buildResponse(context, refresh.session.id), refresh };
  }

  /**
   * Troca o refresh token por um novo + access token novo. Usuário, vínculo e clínica são conferidos de
   * novo no banco; se o acesso foi perdido, a sessão é encerrada.
   */
  async refresh(refreshToken: unknown, client: ClientInfo): Promise<AuthResult> {
    const refresh = await this.sessions.rotate(refreshToken, client);
    const { session } = refresh;

    let context: RequestContext;
    try {
      context = await this.resolver.resolve(session.userId, session.companyId);
    } catch {
      await this.sessions.revokeById(session.id, 'access_lost');
      throw refreshInvalid();
    }
    return { body: await this.buildResponse(context, session.id), refresh };
  }

  async logout(refreshToken: unknown, ip: string | null): Promise<void> {
    const session = await this.sessions.revokeByRefreshToken(refreshToken, 'logout');
    if (session) {
      await this.audit.record({ action: 'auth.logout', entityType: 'session', entityId: session.id, ip, userId: session.userId, companyId: session.companyId });
    }
  }

  async logoutAll(context: RequestContext, ip: string | null): Promise<number> {
    const count = await this.sessions.revokeAllForUser(context.userId, 'logout_all');
    await this.audit.record({ action: 'auth.logout_all', entityType: 'user', entityId: context.userId, ip });
    return count;
  }

  /** Dados do usuário autenticado para o front (sem campos internos). */
  async describe(context: RequestContext): Promise<AuthUserDto> {
    const user = await this.dataSource
      .getRepository(User)
      .findOneOrFail({ where: { id: context.userId }, select: { id: true, name: true, email: true, role: true, photoUpdatedAt: true } });
    const company = context.companyId
      ? await this.dataSource.getRepository(Company).findOneOrFail({ where: { id: context.companyId } })
      : null;
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      company: company
        ? { id: company.id, tradeName: company.tradeName, cnpj: company.cnpj, cnpjFormatted: formatCnpj(company.cnpj) }
        : null,
      photoUpdatedAt: user.photoUpdatedAt?.toISOString() ?? null,
    };
  }

  private async buildResponse(context: RequestContext, sessionId: string): Promise<LoginResponseDto> {
    const claims: AccessTokenClaims = {
      sub: context.userId,
      role: context.role,
      sid: sessionId,
      ...(context.companyId ? { cid: context.companyId } : {}),
    };
    return {
      accessToken: await this.jwt.signAsync(claims),
      tokenType: 'Bearer',
      expiresIn: durationToSeconds(this.config.get('jwt', { infer: true }).expiresIn),
      user: await this.describe(context),
    };
  }
}
