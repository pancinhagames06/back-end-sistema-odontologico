import { MigrationInterface, QueryRunner } from 'typeorm';

/** Clínicas (tenants), contas de usuário e o vínculo usuário ↔ clínica. */
export class CreateCompaniesAndUsers1765890000000 implements MigrationInterface {
  name = 'CreateCompaniesAndUsers1765890000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`companies\` (
        \`id\` char(36) NOT NULL,
        \`legal_name\` varchar(150) NOT NULL,
        \`trade_name\` varchar(120) NOT NULL,
        \`cnpj\` char(14) NOT NULL,
        \`email\` varchar(254) NOT NULL,
        \`phone\` varchar(20) NULL,
        \`status\` enum('active','inactive') NOT NULL DEFAULT 'active',
        \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_companies_cnpj\` (\`cnpj\`),
        CONSTRAINT \`chk_companies_cnpj_shape\` CHECK (REGEXP_LIKE(\`cnpj\`, '^[0-9A-Z]{12}[0-9]{2}$', 'c'))
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`users\` (
        \`id\` char(36) NOT NULL,
        \`name\` varchar(120) NOT NULL,
        \`email\` varchar(254) NOT NULL,
        \`password_hash\` varchar(255) NOT NULL,
        \`role\` enum('admin','dentist','client') NOT NULL,
        \`status\` enum('active','inactive') NOT NULL DEFAULT 'active',
        \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_users_email\` (\`email\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`user_companies\` (
        \`user_id\` char(36) NOT NULL,
        \`company_id\` char(36) NOT NULL,
        \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`user_id\`, \`company_id\`),
        KEY \`idx_user_companies_company\` (\`company_id\`),
        CONSTRAINT \`fk_user_companies_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT \`fk_user_companies_company\` FOREIGN KEY (\`company_id\`) REFERENCES \`companies\` (\`id\`) ON DELETE RESTRICT ON UPDATE NO ACTION
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `user_companies`');
    await queryRunner.query('DROP TABLE `users`');
    await queryRunner.query('DROP TABLE `companies`');
  }
}
