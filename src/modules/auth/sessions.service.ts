import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import type { AppConfig } from '../../config/configuration';
import { generateOpaqueToken, hashToken, looksLikeOpaqueToken } from '../../common/security/opaque-token';
import { AuditService } from '../audit/audit.service';
import { refreshExpired, refreshInvalid } from './auth.errors';
import { AuthRefreshToken } from './entities/auth-refresh-token.entity';
import { AuthSession } from './entities/auth-session.entity';

const DAY_MS = 86_400_000;

export interface IssuedSession {
  session: AuthSession;
  /** Valor em texto do refresh token: vai só no cookie, nunca para o banco. */
  refreshToken: string;
  refreshExpiresAt: Date;
}

export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
}

/**
 * Sessões de login com refresh token rotativo (ADR-0003 revisado):
 * - cada refresh troca o token; o anterior fica marcado como "rotacionado";
 * - token rotacionado usado de novo fora da janela de tolerância = provável roubo: a sessão inteira cai;
 * - validade deslizante (REFRESH_TOKEN_TTL_DAYS) limitada por um teto absoluto (SESSION_MAX_DAYS).
 */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  private get settings() {
    return this.config.get('session', { infer: true });
  }

  async create(userId: string, companyId: string | null, client: ClientInfo): Promise<IssuedSession> {
    return this.dataSource.transaction(async (manager) => {
      const now = Date.now();
      const session = await manager.save(
        manager.create(AuthSession, {
          userId,
          companyId,
          absoluteExpiresAt: new Date(now + this.settings.maxDays * DAY_MS),
          ip: client.ip,
          userAgent: client.userAgent?.slice(0, 255) ?? null,
        }),
      );
      return this.issueRefreshToken(manager, session, now);
    });
  }

  /**
   * Troca um refresh token válido por um novo, na mesma sessão. Linha travada (FOR UPDATE):
   * duas requisições com o mesmo token não conseguem rotacionar ao mesmo tempo.
   */
  async rotate(refreshToken: unknown, client: ClientInfo): Promise<IssuedSession> {
    if (!looksLikeOpaqueToken(refreshToken)) throw refreshInvalid();
    const tokenHash = hashToken(refreshToken);

    const outcome = await this.dataSource.transaction(async (manager) => {
      const current = await manager.findOne(AuthRefreshToken, { where: { tokenHash }, lock: { mode: 'pessimistic_write' } });
      if (!current) return { error: refreshInvalid() };

      const session = await manager.findOne(AuthSession, { where: { id: current.sessionId }, lock: { mode: 'pessimistic_write' } });
      if (!session || session.revokedAt) return { error: refreshInvalid() };

      const now = Date.now();
      if (current.rotatedAt) {
        // Duas abas renovando juntas: a segunda chega com o token antigo poucos segundos depois. Não é roubo;
        // o navegador já recebeu o cookie novo, então basta o front tentar de novo.
        if (now - current.rotatedAt.getTime() <= this.settings.reuseGraceSeconds * 1000) return { error: refreshInvalid() };
        await this.revokeSession(manager, session, 'reuse_detected');
        return { error: refreshInvalid(), reuse: session };
      }
      if (current.expiresAt.getTime() <= now || session.absoluteExpiresAt.getTime() <= now) {
        await this.revokeSession(manager, session, 'expired');
        return { error: refreshExpired() };
      }

      current.rotatedAt = new Date(now);
      await manager.save(current);
      session.lastUsedAt = new Date(now);
      session.ip = client.ip;
      await manager.save(session);
      return { issued: await this.issueRefreshToken(manager, session, now) };
    });

    if (outcome.reuse) {
      this.logger.warn(`Refresh token reutilizado: sessão ${outcome.reuse.id} revogada`);
      await this.audit.record({
        action: 'auth.refresh_reuse',
        entityType: 'session',
        entityId: outcome.reuse.id,
        ip: client.ip,
        userId: outcome.reuse.userId,
        companyId: outcome.reuse.companyId,
      });
    }
    if (outcome.error) throw outcome.error;
    return outcome.issued;
  }

  /** A sessão do access token ainda vale? (chamado a cada requisição pelo guard) */
  async isActive(sessionId: string, userId: string, companyId: string | null): Promise<boolean> {
    const session = await this.dataSource.getRepository(AuthSession).findOne({
      where: { id: sessionId },
      select: { id: true, userId: true, companyId: true, revokedAt: true, absoluteExpiresAt: true },
    });
    return Boolean(
      session &&
        !session.revokedAt &&
        session.userId === userId &&
        session.companyId === companyId &&
        session.absoluteExpiresAt.getTime() > Date.now(),
    );
  }

  /** Revoga a sessão do refresh token (logout). Token desconhecido: não faz nada (logout é idempotente). */
  async revokeByRefreshToken(refreshToken: unknown, reason: string): Promise<AuthSession | null> {
    if (!looksLikeOpaqueToken(refreshToken)) return null;
    return this.dataSource.transaction(async (manager) => {
      const token = await manager.findOne(AuthRefreshToken, { where: { tokenHash: hashToken(refreshToken) } });
      if (!token) return null;
      const session = await manager.findOne(AuthSession, { where: { id: token.sessionId }, lock: { mode: 'pessimistic_write' } });
      if (!session || session.revokedAt) return null;
      await this.revokeSession(manager, session, reason);
      return session;
    });
  }

  async revokeById(sessionId: string, reason: string): Promise<void> {
    await this.dataSource
      .getRepository(AuthSession)
      .update({ id: sessionId, revokedAt: IsNull() }, { revokedAt: new Date(), revokedReason: reason });
  }

  /** Derruba todas as sessões ativas do usuário (sair de todos os aparelhos, troca/redefinição de senha). */
  async revokeAllForUser(userId: string, reason: string, manager: EntityManager = this.dataSource.manager): Promise<number> {
    const result = await manager
      .getRepository(AuthSession)
      .update({ userId, revokedAt: IsNull() }, { revokedAt: new Date(), revokedReason: reason });
    return result.affected ?? 0;
  }

  /** Troca de senha: derruba as outras sessões do usuário e mantém a atual (quem trocou continua logado). */
  async revokeOthers(userId: string, keepSessionId: string | undefined, reason: string): Promise<number> {
    const qb = this.dataSource
      .createQueryBuilder()
      .update(AuthSession)
      .set({ revokedAt: new Date(), revokedReason: reason })
      .where('user_id = :userId AND revoked_at IS NULL', { userId });
    if (keepSessionId) qb.andWhere('id <> :keep', { keep: keepSessionId });
    const result = await qb.execute();
    return result.affected ?? 0;
  }

  private async revokeSession(manager: EntityManager, session: AuthSession, reason: string): Promise<void> {
    session.revokedAt = new Date();
    session.revokedReason = reason;
    await manager.save(session);
  }

  private async issueRefreshToken(manager: EntityManager, session: AuthSession, now: number): Promise<IssuedSession> {
    const refreshToken = generateOpaqueToken();
    const refreshExpiresAt = new Date(
      Math.min(now + this.settings.refreshTtlDays * DAY_MS, session.absoluteExpiresAt.getTime()),
    );
    await manager.save(
      manager.create(AuthRefreshToken, { sessionId: session.id, tokenHash: hashToken(refreshToken), expiresAt: refreshExpiresAt }),
    );
    return { session, refreshToken, refreshExpiresAt };
  }
}
