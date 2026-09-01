import { MigrationInterface, QueryRunner } from "typeorm";

export class readonlyusers1736247050256 implements MigrationInterface {
  name = 'readonlyusers1736247050256'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    const addColumn = `
      ALTER TABLE public.users 
      ADD COLUMN "readonly" BOOLEAN NOT NULL DEFAULT FALSE;
    `;
    await queryRunner.query(addColumn);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    const removeColumn = `
      ALTER TABLE public.users 
      DROP COLUMN "readonly";
    `;
    await queryRunner.query(removeColumn);
  }

}