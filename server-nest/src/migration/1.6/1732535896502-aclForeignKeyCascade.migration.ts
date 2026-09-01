import { MigrationInterface, QueryRunner } from "typeorm";

export class aclForeignKeyCascade1732535896502 implements MigrationInterface {
  name = 'aclForeignKeyCascade1732535896502'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.startTransaction();
    try {
      await queryRunner.query(`ALTER TABLE "acl" DROP CONSTRAINT "FK_cd77bd2c5c4c0cf0cda404f34a3"`);
      await queryRunner.query(`ALTER TABLE "acl" ADD CONSTRAINT "FK_cd77bd2c5c4c0cf0cda404f34a3" FOREIGN KEY ("item_id") REFERENCES public.object_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE`);
      await queryRunner.commitTransaction();
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.startTransaction();
    try {
      await queryRunner.query(`ALTER TABLE "acl" DROP CONSTRAINT "FK_cd77bd2c5c4c0cf0cda404f34a3"`);
      await queryRunner.query(`ALTER TABLE "acl" ADD CONSTRAINT "FK_cd77bd2c5c4c0cf0cda404f34a3" FOREIGN KEY ("item_id") REFERENCES public.object_items(item_id)`);
      await queryRunner.commitTransaction();
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    }
  }

}