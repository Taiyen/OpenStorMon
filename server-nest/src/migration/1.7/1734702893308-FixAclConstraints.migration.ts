import { MigrationInterface, QueryRunner } from "typeorm";

export class FixAclConstraints1734702893308 implements MigrationInterface {
  name = 'FixAclConstraints1734702893308'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.acl 
      DROP CONSTRAINT "FK_cd77bd2c5c4c0cf0cda404f34a3",
      ADD CONSTRAINT "FK_cd77bd2c5c4c0cf0cda404f34a3" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id) ON DELETE CASCADE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.acl 
      DROP CONSTRAINT "FK_cd77bd2c5c4c0cf0cda404f34a3",
      ADD CONSTRAINT "FK_cd77bd2c5c4c0cf0cda404f34a3" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id);
    `);
  }
  
}