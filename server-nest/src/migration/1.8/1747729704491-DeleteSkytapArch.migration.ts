import { MigrationInterface, QueryRunner } from "typeorm";

export class DeleteSkytapArch1747729704491 implements MigrationInterface {
  name = 'DeleteSkytapArch1747729704491'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.object_items WHERE "hw_type" = 'skytap'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}