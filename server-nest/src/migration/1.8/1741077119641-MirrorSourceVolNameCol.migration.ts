import { MigrationInterface, QueryRunner } from "typeorm";

export class MirrorSourceVolNameCol1741077119641 implements MigrationInterface {
  name = 'MirrorSourceVolNameCol1741077119641'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "health_status_mirror_rel" ADD "source_vol_name" varchar NULL DEFAULT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "health_status_mirror_rel" DROP COLUMN "source_vol_name"`);
  }

}