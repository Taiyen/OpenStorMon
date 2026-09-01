import { MigrationInterface, QueryRunner } from "typeorm";

export class AddCasades1764315340493 implements MigrationInterface {
  name = 'AddCasades1764315340493';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE admin_groups
      DROP CONSTRAINT "FK_d3abfd7630936ad6204a4c88783",
      ADD CONSTRAINT "FK_d3abfd7630936ad6204a4c88783"
      FOREIGN KEY ("groupGroupId")
        REFERENCES groups(group_id)
        ON DELETE CASCADE;`
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}