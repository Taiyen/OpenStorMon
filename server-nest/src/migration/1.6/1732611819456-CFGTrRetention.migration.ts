import { MigrationInterface, QueryRunner } from "typeorm";

export class CFGTrRetention1732611819456 implements MigrationInterface {
  name = 'CFGTrRetention1732611819456'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('GLOB_CONF_CHANGES_RETENTION')`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_CONF_CHANGES_RETENTION', 30)`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('GLOB_CONF_CHANGES_RETENTION')`);
  }
  
}