import { Column, Entity } from 'typeorm';
import { CreatedAtColumn, UuidEntity } from '../../../common/database/base-columns';

/** Link de redefinição de senha (uso único). Só o SHA-256 do token é guardado. */
@Entity({ name: 'password_reset_tokens' })
export class PasswordResetToken extends UuidEntity {
  @Column({ name: 'user_id', type: 'char', length: 36 })
  userId: string;

  @Column({ name: 'token_hash', type: 'char', length: 64 })
  tokenHash: string;

  @CreatedAtColumn()
  createdAt: Date;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3 })
  expiresAt: Date;

  @Column({ name: 'used_at', type: 'datetime', precision: 3, nullable: true })
  usedAt: Date | null;

  @Column({ type: 'varchar', length: 45, nullable: true })
  ip: string | null;
}
