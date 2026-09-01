import { MigrationInterface, QueryRunner } from "typeorm";

export class ProxySyncCheck1741339037915 implements MigrationInterface {
  name = 'ProxySyncCheck1741339037915'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "proxy_sync" (
        "ip_host" character varying NOT NULL,
        "alerted" boolean DEFAULT false,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(), 
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_5f3b3b3b3b3b3b3b3b3b3b3b3b3" PRIMARY KEY ("ip_host")
      ); 
    `)
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "proxy_sync"`);
  }
  
}