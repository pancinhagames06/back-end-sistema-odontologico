import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, IsNull, MoreThan } from 'typeorm';
import type { AppConfig } from '../../config/configuration';
import { generateOpaqueToken, hashToken } from '../../common/security/opaque-token';
import { PasswordHasher } from '../../common/security/password-hasher.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { passwordResetMail } from '../mail/templates/password-reset';
import { User, UserStatus } from '../users/entities/user.entity';
import { resetTokenInvalid } from './auth.errors';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import { SessionsService } from './sessions.service';

/** No máximo 3 links por conta por hora (evita usar o sistema para lotar a caixa de alguém). */
const MAX_REQUESTS_PER_HOUR = 3;

/**
 * Recuperação de senha por e-mail.
 * - O pedido é processado DEPOIS da resposta (em segundo plano): o tempo de resposta não revela se o e-mail existe.
 * - Token aleatório de 256 bits; o banco guarda só o SHA-256; vale PASSWORD_RESET_TTL_MINUTES e uma única vez.
 * - Um pedido novo invalida os links anteriores. Redefinir a senha encerra todas as sessões da conta.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);
  /** Pedidos em andamento (para os testes e para o desligamento aguardarem). */
  private readonly pending = new Set<Promise<void>>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
    private readonly passwordHasher: PasswordHasher,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  requestInBackground(email: string, ip: string | null): void {
    const job = new Promise<void>((resolve) => setImmediate(resolve))
      .then(() => this.request(email, ip))
      .catch((error: unknown) => {
        // Sem e-mail no log (dado pessoal).
        this.logger.error(`Falha ao processar pedido de redefinição: ${(error as Error)?.name ?? 'Error'}: ${(error as Error)?.message ?? ''}`);
      })
      .finally(() => this.pending.delete(job));
    this.pending.add(job);
  }

  /** Aguarda os pedidos em segundo plano (testes). */
  async settle(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending]);
  }

  async request(email: string, ip: string | null): Promise<void> {
    const user = await this.dataSource.getRepository(User).findOne({
      where: { email },
      select: { id: true, name: true, email: true, status: true },
    });
    if (!user || user.status !== UserStatus.Active) return;

    const repo = this.dataSource.getRepository(PasswordResetToken);
    const recent = await repo.count({ where: { userId: user.id, createdAt: MoreThan(new Date(Date.now() - 3_600_000)) } });
    if (recent >= MAX_REQUESTS_PER_HOUR) {
      this.logger.warn(`Limite de pedidos de redefinição atingido para o usuário ${user.id}`);
      return;
    }

    const ttlMinutes = this.config.get('passwordResetTtlMinutes', { infer: true });
    const token = generateOpaqueToken();
    await this.dataSource.transaction(async (manager) => {
      await manager.update(PasswordResetToken, { userId: user.id, usedAt: IsNull() }, { usedAt: new Date() });
      await manager.save(
        manager.create(PasswordResetToken, {
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + ttlMinutes * 60_000),
          ip,
        }),
      );
    });

    const link = `${this.config.get('frontendUrl', { infer: true })}/redefinir-senha?token=${token}`;
    await this.mail.send(passwordResetMail(user.email, user.name, link, ttlMinutes));
    await this.audit.record({ action: 'auth.password_reset_requested', entityType: 'user', entityId: user.id, ip, userId: user.id, companyId: null });
  }

  async reset(token: string, newPassword: string, ip: string | null): Promise<void> {
    const tokenHash = hashToken(token);
    const passwordHash = await this.passwordHasher.hash(newPassword);

    const userId = await this.dataSource.transaction(async (manager) => {
      const record = await manager.findOne(PasswordResetToken, { where: { tokenHash }, lock: { mode: 'pessimistic_write' } });
      if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) throw resetTokenInvalid();

      const user = await manager.findOne(User, { where: { id: record.userId }, select: { id: true, status: true } });
      if (!user || user.status !== UserStatus.Active) throw resetTokenInvalid();

      await manager.update(User, { id: user.id }, { passwordHash });
      // Este e qualquer outro link pendente deixam de valer.
      await manager.update(PasswordResetToken, { userId: user.id, usedAt: IsNull() }, { usedAt: new Date() });
      // Quem estava logado (inclusive quem pode ter roubado a senha) sai de todos os aparelhos.
      await this.sessions.revokeAllForUser(user.id, 'password_reset', manager);
      return user.id;
    });

    await this.audit.record({ action: 'auth.password_reset', entityType: 'user', entityId: userId, ip, userId, companyId: null });
  }
}
