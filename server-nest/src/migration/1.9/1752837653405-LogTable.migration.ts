import { MigrationInterface, QueryRunner } from "typeorm";

export class LogTable1752837653405 implements MigrationInterface {
  name = 'LogTable1752837653405'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    // log_id serial4 NOT NULL, -> pk se nelíbí hypertable
    //CONSTRAINT "PK_5ae34ff09feccbdb0fa7022fde7" PRIMARY KEY (log_id)

    await queryRunner.query(`
      CREATE TABLE public.logs (
        log_id serial4 NOT NULL,
        item_id varchar NOT NULL,
        "time" timestamptz NOT NULL,
        message text NOT NULL,
        metadata jsonb NULL,
        severity varchar NOT NULL,
        CONSTRAINT "PK_a39ee0bf79e1a4d814ce065e03c" PRIMARY KEY (log_id, item_id, "time")
      );
      CREATE INDEX "IDX_1055b0020e2b5c1ce0972a22a5" ON public.logs USING btree (severity);
      CREATE INDEX "IDX_56c7a26e7b5edcc9678cb9bdfd" ON public.logs USING btree (item_id, "time");


      -- public.logs foreign keys

      ALTER TABLE public.logs ADD CONSTRAINT "FK_02e93fd257e6b06159ef7443ed2" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE;
    `);

    // SELECT create_hypertable('public.logs', by_range('time', INTERVAL '1 day'));
    await queryRunner.query(`
      SELECT create_hypertable('public.logs', 'time', chunk_time_interval => INTERVAL '1 day');

      ALTER TABLE public.logs SET (timescaledb.compress,
        timescaledb.compress_orderby = 'log_id DESC',
        timescaledb.compress_segmentby = 'item_id'
      );

      SELECT add_compression_policy('public.logs', compress_after => INTERVAL '1 day');

      SELECT add_retention_policy('public.logs', drop_after => INTERVAL '30 days');
    `)
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE public.logs;
    `);
  }
}