import { MigrationInterface, QueryRunner } from "typeorm";

export class SummaryFavorties1750848552776 implements MigrationInterface {
  name = 'SummaryFavorties1750848552776'

  public async up(queryRunner: QueryRunner): Promise<void> {

    await queryRunner.query(`
      CREATE TABLE public."menu_favorites" (
        "url" character varying NOT NULL,
        "user_id" integer NOT NULL,
        "label" character varying NOT NULL,
        PRIMARY KEY ("url", "user_id", "label"),
        FOREIGN KEY ("user_id") REFERENCES public."users"("user_id") ON DELETE CASCADE
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE public."menu_favorites"
    `);
  }

}