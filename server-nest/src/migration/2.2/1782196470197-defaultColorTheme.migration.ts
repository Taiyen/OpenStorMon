import { MigrationInterface, QueryRunner } from "typeorm";

export class defaultColorTheme1782196470197 implements MigrationInterface {
  name = 'defaultColorTheme1782196470197'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // darkMode === true  ->  theme 'dark'
    await queryRunner.query(
      `UPDATE public.users SET configuration = jsonb_set(COALESCE(configuration, '{}')::jsonb, '{theme}', '"dark"'::jsonb, true) WHERE (configuration->>'darkMode')::boolean IS TRUE`
    )
    // theme 'original'  ->  theme 'blue'
    await queryRunner.query(
      `UPDATE public.users SET configuration = jsonb_set(COALESCE(configuration, '{}')::jsonb, '{theme}', '"blue"'::jsonb, true) WHERE configuration->>'theme' = 'original'`
    )
    // no theme set  ->  default theme 'blue'
    await queryRunner.query(
      `UPDATE public.users SET configuration = jsonb_set(COALESCE(configuration, '{}')::jsonb, '{theme}', '"blue"'::jsonb, true) WHERE configuration IS NULL OR configuration->>'theme' IS NULL`
    )
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE public.users SET configuration = configuration - 'theme'`
    )
  }

}
