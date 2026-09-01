import { MigrationInterface, QueryRunner } from "typeorm";

export class PingStatusTable1758102118248 implements MigrationInterface {
  name = 'PingStatusTable1758102118248'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE if not exists public.ping_status (
      	item_id varchar NOT NULL,
      	ip_address varchar NOT NULL,
      	status public.hs_v1 DEFAULT 'unknown'::hs_v1 NOT NULL,
      	created_at timestamptz DEFAULT now() NOT NULL,
      	updated_at timestamptz DEFAULT now() NOT NULL,
      	CONSTRAINT ping_status_pkey PRIMARY KEY (item_id, ip_address)
      );
    `);
    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
     await queryRunner.query(`drop table public.ping_status`);
  }
  
}