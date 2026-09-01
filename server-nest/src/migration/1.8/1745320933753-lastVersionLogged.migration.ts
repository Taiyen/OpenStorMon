import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class LastVersionLogged1745320933753 implements MigrationInterface {
  name = 'LastVersionLogged1745320933753'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn('users', new TableColumn({
          name: 'last_logged_version',
          type: 'varchar',
          isNullable: true,
          default: null
        }));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('users', 'last_logged_version');
  }
}