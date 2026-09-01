import { MigrationInterface, QueryRunner } from "typeorm";

export class FreenasToTruenas1747811766661 implements MigrationInterface {
  name = 'FreenasToTruenas1747811766661'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`UPDATE public.object_items SET hw_type = 'truenas' WHERE hw_type = 'freenas'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}