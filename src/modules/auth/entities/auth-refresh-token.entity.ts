import { Column, Entity } from 'typeorm';
import { CreatedAtColumn, UuidEntity } from '../../../common/database/base-columns';

/** Refresh token de uma sessão. Só o SHA-256 é guardado. rotated_at preenchido = já foi trocado. */
@Entity({ name: 'auth_refresh_tokens' })
export class AuthRefreshToken extends UuidEntity {
  @Column({ name: 'session_id', type: 'char', length: 36 })
  sessionId: string;

  @Column({ name: 'token_hash', type: 'char', length: 64 })
  tokenHash: string;

  @CreatedAtColumn()
  createdAt: Date;

  @Column({ name: 'expires_at', type: 'datetime', precision: 3 })
  expiresAt: Date;

  @Column({ name: 'rotated_at', type: 'datetime', precision: 3, nullable: true })
  rotatedAt: Date | null;
}
