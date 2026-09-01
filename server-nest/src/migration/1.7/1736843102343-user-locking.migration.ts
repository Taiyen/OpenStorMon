import { MigrationInterface, QueryRunner, QueryRunnerAlreadyReleasedError, Table, TableColumn } from "typeorm";

export class UserLocking1736843102343 implements MigrationInterface {
  name = 'user-locking1736843102343';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn('users', new TableColumn({
      name: 'locked',
      type: 'boolean',
      isNullable: false,
      default: false
    }));

    await queryRunner.addColumn('users', new TableColumn({
      name: 'failed_login_attempts',
      type: 'int',
      isNullable: false,
      default: 0
    }));

    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('GLOB_FAILED_LOGIN_ATTEMPTS_LIMIT', 10)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('users', 'failed_login_attempts');
    await queryRunner.dropColumn('users', 'locked');
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('GLOB_FAILED_LOGIN_ATTEMPTS_LIMIT')`);
  }
}