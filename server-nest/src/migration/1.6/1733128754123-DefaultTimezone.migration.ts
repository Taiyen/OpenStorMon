import { MigrationInterface, QueryRunner } from "typeorm";

export class DefaultTimezone1733128754123 implements MigrationInterface {
  name = 'DefaultTimezone1733128754123'
  
  public async up(queryRunner: QueryRunner): Promise<void> {

    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('GLOB_DEFAULT_TIMEZONE')`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_DEFAULT_TIMEZONE', '${timezone}');`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('GLOB_DEFAULT_TIMEZONE')`);
  }
  
}