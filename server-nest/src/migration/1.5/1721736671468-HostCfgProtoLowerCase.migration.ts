import { MigrationInterface, QueryRunner } from "typeorm";

export class HostCfgProtoLowerCase1721736671468 implements MigrationInterface {
  name = 'HostCfgProtoLowerCase1721736671468'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const keys: {key:string}[] = await queryRunner.query(`SELECT DISTINCT KEY FROM hostcfg, LATERAL jsonb_each_text(data) WHERE lower(KEY) LIKE '%proto';`);
    for (const proto of keys) {
      await queryRunner.query(`UPDATE hostcfg SET "data" = jsonb_set("data",'{${proto.key}}', to_jsonb(lower("data"->>'${proto.key}')), FALSE) WHERE "data"->>'${proto.key}' IS NOT NULL;`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}