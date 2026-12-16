import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Sessões de login (refresh token com rotação) e tokens de redefinição de senha.
 * Tokens NUNCA são guardados em texto: só o SHA-256 (são valores aleatórios de 256 bits).
 */
export class CreateAuthSessions1765910000000 implements MigrationInterface {
  name = 'CreateAuthSessions1765910000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const TAIL = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci';

    // Uma sessão = um login num aparelho. O access token carrega o id da sessão (claim "sid"):
    // revogar a sessão derruba na hora o access token e o refresh token dela.
    await queryRunner.query(`
      CREATE TABLE \`auth_sessions\` (
        \`id\` char(36) NOT NULL,
        \`user_id\` char(36) NOT NULL,
        \`company_id\` char(36) NULL,
        \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`last_used_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`absolute_expires_at\` datetime(3) NOT NULL,
        \`revoked_at\` datetime(3) NULL,
        \`revoked_reason\` varchar(40) NULL,
        \`ip\` varchar(45) NULL,
        \`user_agent\` varchar(255) NULL,
        PRIMARY KEY (\`id\`),
        KEY \`idx_auth_sessions_user\` (\`user_id\`, \`revoked_at\`),
        CONSTRAINT \`fk_auth_sessions_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE RESTRICT,
        CONSTRAINT \`fk_auth_sessions_company\` FOREIGN KEY (\`company_id\`) REFERENCES \`companies\` (\`id\`) ON DELETE RESTRICT
      ) ${TAIL}`);

    // Cada refresh troca o token (rotação). Um token já trocado usado de novo = indício de roubo:
    // a sessão inteira é revogada.
    await queryRunner.query(`
      CREATE TABLE \`auth_refresh_tokens\` (
        \`id\` char(36) NOT NULL,
        \`session_id\` char(36) NOT NULL,
        \`token_hash\` char(64) NOT NULL,
        \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`expires_at\` datetime(3) NOT NULL,
        \`rotated_at\` datetime(3) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_auth_refresh_tokens_hash\` (\`token_hash\`),
        KEY \`idx_auth_refresh_tokens_session\` (\`session_id\`),
        CONSTRAINT \`fk_auth_refresh_tokens_session\` FOREIGN KEY (\`session_id\`) REFERENCES \`auth_sessions\` (\`id\`) ON DELETE RESTRICT
      ) ${TAIL}`);

    // Link de redefinição de senha: uso único, curta duração.
    await queryRunner.query(`
      CREATE TABLE \`password_reset_tokens\` (
        \`id\` char(36) NOT NULL,
        \`user_id\` char(36) NOT NULL,
        \`token_hash\` char(64) NOT NULL,
        \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`expires_at\` datetime(3) NOT NULL,
        \`used_at\` datetime(3) NULL,
        \`ip\` varchar(45) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_password_reset_tokens_hash\` (\`token_hash\`),
        KEY \`idx_password_reset_tokens_user\` (\`user_id\`, \`created_at\`),
        CONSTRAINT \`fk_password_reset_tokens_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE RESTRICT
      ) ${TAIL}`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `password_reset_tokens`');
    await queryRunner.query('DROP TABLE `auth_refresh_tokens`');
    await queryRunner.query('DROP TABLE `auth_sessions`');
  }
}
