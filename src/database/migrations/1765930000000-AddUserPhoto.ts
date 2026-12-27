import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Foto de perfil (etapa da conta). O arquivo fica no armazenamento (ADR-0004), fora do banco; aqui só a chave gerada
 * pelo servidor, o tipo e quando mudou (o front usa a data para não mostrar a foto antiga do cache).
 */
export class AddUserPhoto1765930000000 implements MigrationInterface {
  name = 'AddUserPhoto1765930000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`users\`
        ADD \`photo_key\` varchar(64) NULL,
        ADD \`photo_mime\` varchar(20) NULL,
        ADD \`photo_updated_at\` datetime(3) NULL,
        ADD CONSTRAINT \`chk_users_photo\` CHECK ((\`photo_key\` IS NULL) = (\`photo_mime\` IS NULL))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`users\`
        DROP CHECK \`chk_users_photo\`,
        DROP COLUMN \`photo_updated_at\`,
        DROP COLUMN \`photo_mime\`,
        DROP COLUMN \`photo_key\`
    `);
  }
}
