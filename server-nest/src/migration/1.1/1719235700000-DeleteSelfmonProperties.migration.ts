import { MigrationInterface, QueryRunner } from "typeorm";

export class DeleteSelfmonProperties1719235700000 implements MigrationInterface {
  name = 'DeleteSelfmonProperties1719235700000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      delete from item_properties where property_name = 'ip_address' and property_value = '127.0.0.1';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}