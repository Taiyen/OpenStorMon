import { MigrationInterface, QueryRunner } from "typeorm";

export class ProcessSnapshotTable1785196800000 implements MigrationInterface {
  name = 'ProcessSnapshotTable1785196800000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "process_snapshots" (
        item_id character varying NOT NULL,
        "timestamp" TIMESTAMP WITH TIME ZONE NOT NULL,
        reason character varying NULL,
        processes jsonb NOT NULL,
        CONSTRAINT "PK_process_snapshot" PRIMARY KEY (item_id, "timestamp"),
        CONSTRAINT "FK_process_snapshot_item" FOREIGN KEY (item_id) REFERENCES "object_items" (item_id) ON DELETE CASCADE ON UPDATE NO ACTION
    )`);
    await queryRunner.query(`
      SELECT create_hypertable('public.process_snapshots', 'timestamp', chunk_time_interval => INTERVAL '1 day', migrate_data => true);

      ALTER TABLE public.process_snapshots SET (timescaledb.compress,
        timescaledb.compress_orderby = 'timestamp DESC',
        timescaledb.compress_segmentby = 'item_id'
      );

      SELECT add_compression_policy('public.process_snapshots', compress_after => INTERVAL '1 day');

      SELECT add_retention_policy('public.process_snapshots', drop_after => INTERVAL '7 days');
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      SELECT remove_retention_policy('public.process_snapshots', if_exists => true);
      SELECT remove_compression_policy('public.process_snapshots', if_exists => true);
      ALTER TABLE public.process_snapshots SET (timescaledb.compress = false);
    `);
    await queryRunner.query(`DROP TABLE "process_snapshots"`);
  }

}
