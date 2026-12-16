import { Column, Entity } from 'typeorm';
import { CreatedAtColumn, UuidEntity } from '../../../common/database/base-columns';

/** Um login num aparelho. Sem company_id obrigatório: o cliente não tem clínica (ver multi-tenancy.md). */
@Entity({ name: 'auth_sessions' })
export class AuthSession extends UuidEntity {
  @Column({ name: 'user_id', type: 'char', length: 36 })
  userId: string;

  @Column({ name: 'company_id', type: 'char', length: 36, nullable: true })
  companyId: string | null;

  @CreatedAtColumn()
  createdAt: Date;

  @Column({ name: 'last_used_at', type: 'datetime', precision: 3, default: () => 'CURRENT_TIMESTAMP(3)' })
  lastUsedAt: Date;

  /** Limite absoluto: depois disso é preciso entrar de novo, mesmo renovando sempre. */
  @Column({ name: 'absolute_expires_at', type: 'datetime', precision: 3 })
  absoluteExpiresAt: Date;

  @Column({ name: 'revoked_at', type: 'datetime', precision: 3, nullable: true })
  revokedAt: Date | null;

  /** logout | logout_all | reuse_detected | password_reset | user_inactive | access_lost */
  @Column({ name: 'revoked_reason', type: 'varchar', length: 40, nullable: true })
  revokedReason: string | null;

  @Column({ type: 'varchar', length: 45, nullable: true })
  ip: string | null;

  @Column({ name: 'user_agent', type: 'varchar', length: 255, nullable: true })
  userAgent: string | null;
}
