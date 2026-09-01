import { MigrationInterface, QueryRunner } from "typeorm";

export class IncludeGraphsSetting1738054246473 implements MigrationInterface {
  name = 'IncludeGraphsSetting1738054246473'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('ALERTING_INCLUDE_GRAPHS')`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('ALERTING_INCLUDE_GRAPHS', 8)`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('ALERTING_INCLUDE_GRAPHS')`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('ALERTING_INCLUDE_GRAPHS', 25)`);
  }
  
}