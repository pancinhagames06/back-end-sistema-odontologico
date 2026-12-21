import type { MigrationInterface, QueryRunner } from 'typeorm';

/** D21: cargo de recepcionista. Ela pertence a uma clínica pelo user_companies, como admin e dentista. */
export class AddReceptionistRole1765920000000 implements MigrationInterface {
  name = 'AddReceptionistRole1765920000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TABLE `users` MODIFY `role` enum('admin','dentist','receptionist','client') NOT NULL",
    );
  }

  /** Desfazer só é possível sem recepcionistas: o MySQL recusa um valor que sai do enum. */
  async down(queryRunner: QueryRunner): Promise<void> {
    const rows = (await queryRunner.query("SELECT COUNT(*) AS total FROM `users` WHERE `role` = 'receptionist'")) as Array<{
      total: string | number;
    }>;
    if (Number(rows[0]?.total ?? 0) > 0) {
      throw new Error('Existem recepcionistas cadastradas: desative/remova-as antes de desfazer esta migration.');
    }
    await queryRunner.query("ALTER TABLE `users` MODIFY `role` enum('admin','dentist','client') NOT NULL");
  }
}
