import { MigrationInterface, QueryRunner } from "typeorm";

export class AixLog1745564152057 implements MigrationInterface {
  name = 'AixLog1745564152057'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.log_aix (
        sequence_number int4 NOT NULL,
        item_id varchar NOT NULL,
        "time" timestamptz NOT NULL,
        "label" varchar NOT NULL,
        resource_name varchar NOT NULL,
        resource_type varchar NOT NULL,
        description varchar NOT NULL,
        sense_data jsonb NULL,
        CONSTRAINT "PK_b122f65f719bbabc663c50103cd" PRIMARY KEY (sequence_number, item_id)
      );

      ALTER TABLE public.log_aix ADD CONSTRAINT "FK_fc3af3a827e7d950d1357824e94" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE public.log_aix;
    `);
  }
}