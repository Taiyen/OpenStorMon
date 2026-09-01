import { MigrationInterface, QueryRunner } from "typeorm";

export class AddDefaultDebug1748596142656 implements MigrationInterface {
  name = 'AddDefaultDebug1748596142656'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hwTypes = await queryRunner.query(`
      SELECT hw_type FROM public.hw_types
    `)
    console.log(hwTypes)
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}