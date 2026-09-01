import { MigrationInterface, QueryRunner } from "typeorm";

export class LdapReadonlyList1770638720873 implements MigrationInterface {
  name = 'LdapReadonlyList1770638720873';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
ALTER TABLE ldaps
	ALTER COLUMN readonly_user_group TYPE VARCHAR[] USING
		CASE
			WHEN readonly_user_group IS NULL THEN '{}'
			ELSE ARRAY[readonly_user_group]
		END,
	ALTER COLUMN readonly_user_group SET DEFAULT '{}',
  ALTER COLUMN readonly_user_group SET NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
ALTER TABLE ldaps
	ALTER COLUMN readonly_user_group TYPE VARCHAR USING readonly_user_group[1],
	ALTER COLUMN readonly_user_group DROP NOT NULL;
      `);
  }

}