import { MigrationInterface, QueryRunner } from "typeorm";

export class WelcomeMessage1761032824805 implements MigrationInterface {
  name = 'WelcomeMessage1761032824805'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_WELCOME_MESSAGE', NULL) ON CONFLICT (key) DO NOTHING`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_WELCOME_MESSAGE_POSITION', 'left') ON CONFLICT (key) DO NOTHING`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_WELCOME_MESSAGE_ENABLED', false) ON CONFLICT (key) DO NOTHING`);
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'PUBLIC_CUSTOM_WELCOME_MESSAGE_HTML'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'GLOB_WELCOME_MESSAGE'`);
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'GLOB_WELCOME_MESSAGE_POSITION'`);
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'GLOB_WELCOME_MESSAGE_ENABLED'`);
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('PUBLIC_CUSTOM_WELCOME_MESSAGE_HTML', NULL) ON CONFLICT (key) DO NOTHING`);
  }
}