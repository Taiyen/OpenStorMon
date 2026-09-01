import { MigrationInterface, QueryRunner } from "typeorm";

export class CustomLoginMessage1756725739443 implements MigrationInterface {
  name = 'CustomLoginMessage1756725739443'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('PUBLIC_CUSTOM_WELCOME_MESSAGE_HTML', '')`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'PUBLIC_CUSTOM_WELCOME_MESSAGE_HTML'`);
  }  
}