import { MigrationInterface, QueryRunner } from "typeorm";

export class MirrorNewPK1741091719143 implements MigrationInterface {
  name = 'MirrorNewPK1741091719143'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("truncate health_status_mirror_rel cascade");
    await queryRunner.query(`ALTER TABLE "health_status_mirror_rel" DROP CONSTRAINT "health_status_mirror_rel_pkey"`);
    await queryRunner.query(`ALTER TABLE "health_status_mirror_rel" ADD CONSTRAINT "health_status_mirror_rel_pkey" PRIMARY KEY ("source_vol_id", "target_vol_id", "system_name", "remote_system_name", "source_vol_name", "target_vol_name")`);
    await queryRunner.query(`ALTER TABLE "health_status_mirror_rel" ALTER COLUMN "source_hostcfg_id" DROP NOT NULL`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("truncate health_status_mirror_rel cascade");
    await queryRunner.query(`ALTER TABLE "health_status_mirror_rel" DROP CONSTRAINT "health_status_mirror_rel_pkey"`);
    await queryRunner.query(`ALTER TABLE "health_status_mirror_rel" ALTER COLUMN "source_hostcfg_id" SET NOT NULL`);
    await queryRunner.query(`ALTER TABLE "health_status_mirror_rel" ADD CONSTRAINT "health_status_mirror_rel_pkey" PRIMARY KEY ("source_vol_id", "source_hostcfg_id", "target_vol_id")`);
  }

}