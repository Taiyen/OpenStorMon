import { MigrationInterface, QueryRunner } from "typeorm";

export class defaultDataRetention1712234000000 implements MigrationInterface {
  name = 'defaultDataRetention1712234000000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'GLOB_DATA_RETENTION'`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_DATA_RETENTION', 30)`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'GLOB_DATA_RETENTION'`);
  }
  
}