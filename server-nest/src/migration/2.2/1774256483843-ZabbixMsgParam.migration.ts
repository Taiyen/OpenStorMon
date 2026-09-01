import { MigrationInterface, QueryRunner } from "typeorm";

export class ZabbixMsgParam1774256483843 implements MigrationInterface {
  name = 'ZabbixMsgParam1774256483843'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.zabbix_integrations ADD COLUMN zabbix_msg varchar NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.zabbix_integrations DROP COLUMN zabbix_msg;
    `);
  }
  
}