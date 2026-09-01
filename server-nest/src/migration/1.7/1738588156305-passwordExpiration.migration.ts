import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class passwordExpiration1738588156305 implements MigrationInterface {
  name = 'passwordExpiration1738588156305'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn('users', new TableColumn({
      name: 'password_updated_at',
      type: 'timestamptz',
      isNullable: false,
      default: `now()`
    }));

    await queryRunner.addColumn('users', new TableColumn({
      name: 'password_never_expires',
      type: 'boolean',
      isNullable: false,
      default: false
    }));

    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('PASSWORD_EXPIRATION_DAYS', 0)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('users', 'password_updated_at');
    await queryRunner.dropColumn('users', 'password_never_expires');
    await queryRunner.query(`DELETE FROM public.settings WHERE key in ('PASSWORD_EXPIRATION_DAYS')`);
  }

}