import { MigrationInterface, QueryRunner } from "typeorm";

export class RemoveFromMenuAfterWeek1729248421469 implements MigrationInterface {
  name = 'RemoveFromMenuAfterWeek1729248421469'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE settings
      SET value = 7
      WHERE key = 'GLOB_REMOVE_FROM_MENU' and value = '30';`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE settings
      SET value = 30
      WHERE key = 'GLOB_REMOVE_FROM_MENU' and value = '7';`);
  }
  
}