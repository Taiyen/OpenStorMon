import { MigrationInterface, QueryRunner } from "typeorm";

export class ShowDeletedItems1738928806766 implements MigrationInterface {
  name = 'ShowDeletedItems1738928806766'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_SHOW_DELETED_ITEMS', true)`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('GLOB_SHOW_DELETED_ITEMS')`);
  }
  
}