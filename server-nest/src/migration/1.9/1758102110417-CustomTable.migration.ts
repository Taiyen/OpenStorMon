import { MigrationInterface, QueryRunner } from "typeorm";

export class CustomTable1758102110417 implements MigrationInterface {
  name = 'CustomTable1758102110417'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
     await queryRunner.query(`
        CREATE TABLE if not exists public.custom_table (
        	item_id varchar NOT NULL,
        	table_name varchar NOT NULL,
        	table_contents jsonb NULL,
        	CONSTRAINT "add" PRIMARY KEY (item_id, table_name)
        );
      `);
     await queryRunner.query(`
        ALTER TABLE public.custom_table ADD CONSTRAINT "FK_custom_table_oi_id" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id) ON DELETE CASCADE;
      `);
    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
     await queryRunner.query(`drop table public.custom_table`);
  }
  
}