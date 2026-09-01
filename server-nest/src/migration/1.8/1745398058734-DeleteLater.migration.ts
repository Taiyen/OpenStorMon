import { MigrationInterface, QueryRunner } from "typeorm";

export class DeleteLater1745398058734 implements MigrationInterface {
  name    = 'DeleteLater1745398058734'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE public.delete_later (
                            	item_id varchar NOT NULL,
                            	created_at timestamptz NOT NULL,
                            	updated_at timestamptz NOT NULL
                            );`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE public.delete_later;`);
  }
}