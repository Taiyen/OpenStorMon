import { MigrationInterface, QueryRunner } from "typeorm";

export class HsMirrorStateBefore1759144534246 implements MigrationInterface {
  name = 'HsMirrorStateBefore1759144534246'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "health_status_mirror_rel" ADD "state_before" character varying NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "health_status_mirror_rel" DROP COLUMN "state_before"`);
  }

}