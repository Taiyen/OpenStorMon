import { MigrationInterface, QueryRunner } from "typeorm";

export class RetentionsDefaults1722512000000 implements MigrationInterface {
  name = 'RetentionsDefaults1722512000000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('GLOB_DATA_RETENTION', 'GLOB_REMOVE_FROM_MENU')`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_DATA_RETENTION', 365), ('GLOB_REMOVE_FROM_MENU', 30)`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('GLOB_DATA_RETENTION', 'GLOB_REMOVE_FROM_MENU')`);
  }
  
}