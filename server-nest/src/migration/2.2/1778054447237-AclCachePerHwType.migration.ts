import { MigrationInterface, QueryRunner } from "typeorm";

export class AclCachePerHwType1778054447237 implements MigrationInterface {
  name = 'AclCachePerHwType1778054447237'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS public.acl_tree_cache`);
    await queryRunner.query(`
      CREATE TABLE public.acl_tree_cache (
        hw_type varchar NOT NULL,
        "timestamp" timestamptz DEFAULT now() NOT NULL,
        treejson varchar NOT NULL,
        CONSTRAINT "PK_acl_tree_cache_hw_type" PRIMARY KEY (hw_type)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS public.acl_tree_cache`);
    await queryRunner.query(`
      CREATE TABLE public.acl_tree_cache (
        id int4 NOT NULL,
        "timestamp" timestamptz DEFAULT now() NOT NULL,
        treejson varchar NOT NULL,
        CONSTRAINT "PK_91b7103b16ddf1747e2a401b173" PRIMARY KEY (id)
      )
    `);
  }

}