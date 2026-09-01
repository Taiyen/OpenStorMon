import { MigrationInterface, QueryRunner } from "typeorm";

export class MirrorFreezeTime1741004868574 implements MigrationInterface {
  name = 'MirrorFreezeTime1741004868574'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "health_status_mirror_rel"
      ALTER COLUMN freeze_time SET DATA TYPE TIMESTAMPTZ USING NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "health_status_mirror_rel"
      ALTER COLUMN freeze_time SET DATA TYPE INTEGER USING NULL;
    `);
  }

}