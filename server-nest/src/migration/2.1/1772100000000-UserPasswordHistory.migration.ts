import { MigrationInterface, QueryRunner } from "typeorm";

export class UserPasswordHistory1772100000000 implements MigrationInterface {
  name = 'UserPasswordHistory1772100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS public.user_password_history (
        user_password_history_id SERIAL PRIMARY KEY,
        user_id integer NOT NULL,
        password_hash varchar NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT fk_user_password_history_user
          FOREIGN KEY (user_id)
          REFERENCES public.users (user_id)
          ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_user_password_history_user_created
      ON public.user_password_history (user_id, created_at DESC)
    `);

    await queryRunner.query(`
      INSERT INTO public.settings (key, value)
      VALUES ('PASSWORD_HISTORY_COUNT', 1)
      ON CONFLICT (key) DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS public.user_password_history`);
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'PASSWORD_HISTORY_COUNT'`);
  }
}
