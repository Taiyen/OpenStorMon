import { MigrationInterface, QueryRunner } from "typeorm";

export class EventsTable1769761295696 implements MigrationInterface {
  name = 'EventsTable1769761295696';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.events (
        event_id serial4 NOT NULL,
        item_id varchar NOT NULL,
        "type" varchar NOT NULL,
        "time" timestamptz NOT NULL,
        "data" _text NOT NULL,
        CONSTRAINT "PK_b99153380acaf08c41a00609629" PRIMARY KEY (event_id, "time")
      );
      CREATE INDEX "IDX_43330ca3e31ede4bd3715a4f64" ON public.events USING btree (item_id, type, "time");
    `);

    await queryRunner.query(`
      ALTER TABLE public.events ADD CONSTRAINT "FK_92e1d5a5d1caca084d47b1ace2b" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE;
    `);

    await queryRunner.query(`
      SELECT create_hypertable('public.events', 'time', chunk_time_interval => INTERVAL '1 day');

      ALTER TABLE public.events SET (timescaledb.compress,
        timescaledb.compress_orderby = 'time DESC, event_id',
        timescaledb.compress_segmentby = 'item_id, type'
      );

      SELECT add_compression_policy('public.events', compress_after => INTERVAL '7 days');

      SELECT add_retention_policy('public.events', drop_after => INTERVAL '30 days');
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE public.events;`);
  }

}