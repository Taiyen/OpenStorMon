import { MigrationInterface, QueryRunner } from "typeorm";

export class SnapshotsTable1760347582991 implements MigrationInterface {
  name = 'SnapshotsTable1760347582991'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "snapshots" (
        source_item_id character varying NOT NULL,
        target_item_id character varying NOT NULL,
        source_hostcfg_id character varying NOT NULL,
        source_vol_id character varying NOT NULL,
        target_vol_id character varying NOT NULL,
        name character varying NULL,
        "group" character varying NULL,
        progress integer NULL,
        severity character varying NOT NULL,
        start_time TIMESTAMP WITH TIME ZONE NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
        CONSTRAINT "PK_snapshot" PRIMARY KEY (source_item_id, target_item_id),
        CONSTRAINT "FK_snapshot_source_item" FOREIGN KEY (source_item_id) REFERENCES "object_items" (item_id) ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_snapshot_target_item" FOREIGN KEY (target_item_id) REFERENCES "object_items" (item_id) ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_snapshot_source_hostcfg" FOREIGN KEY (source_hostcfg_id) REFERENCES "hostcfg" (hostcfg_id) ON DELETE CASCADE ON UPDATE NO ACTION
    )`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "snapshots"`);
  }

}