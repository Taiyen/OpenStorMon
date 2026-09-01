import { MigrationInterface, QueryRunner } from "typeorm";

export class aclcache1725606032552 implements MigrationInterface {
  name = 'aclcache1725606032552'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    const query = `
      CREATE TABLE public.acl_tree_cache (
        id int4 NOT NULL,
        "timestamp" timestamptz DEFAULT now() NOT NULL,
        treejson varchar NOT NULL,
        CONSTRAINT "PK_91b7103b16ddf1747e2a401b173" PRIMARY KEY (id)
      )
    `;
    await queryRunner.query(query);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    const query = `DROP TABLE public.acl_tree_cache`;
    await queryRunner.query(query);
  }
  
}