import { MigrationInterface, QueryRunner } from "typeorm";

export class UserShowReleaseNotesConfProperty1732187525786 implements MigrationInterface {
  name = 'UserShowReleaseNotesConfProperty1732187525786'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE public.users SET configuration = jsonb_set(COALESCE(configuration, '{}')::jsonb, '{showReleaseNotes}', 'true'::jsonb, true) WHERE configuration IS NULL OR configuration::text NOT LIKE '%showReleaseNotes%'`
    )
    await queryRunner.query(
      `ALTER TABLE public.versions ALTER upgraded_at TYPE timestamptz USING upgraded_at AT TIME ZONE 'UTC';`
    )
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE public.users SET configuration = configuration - 'showReleaseNotes'`
    )
    await queryRunner.query(
      `ALTER TABLE public.versions ALTER upgraded_at TYPE timestamp;`
    )
  }
  
}