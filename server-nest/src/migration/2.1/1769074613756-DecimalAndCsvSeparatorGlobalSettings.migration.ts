import { MigrationInterface, QueryRunner } from "typeorm";

export class DecimalAndCsvSeparatorGlobalSettings1769074613756 implements MigrationInterface {
  name = 'DecimalAndCsvSeparatorGlobalSettings1769074613756';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_DECIMAL_SEPARATOR', '.') ON CONFLICT (key) DO NOTHING`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_CSV_SEPARATOR', ',') ON CONFLICT (key) DO NOTHING`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'GLOB_DECIMAL_SEPARATOR'`);
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'GLOB_CSV_SEPARATOR'`);
  }
}