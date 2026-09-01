import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class SolarisMemPercent1772538092557 implements MigrationInterface {
  name = 'SolarisMemPercent1772538092557'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_solaris_osagent', 'tmp1', 'mem_percent', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_solaris_osagent', 'mem_percent', 'tmp1', queryRunner);
  }
  
}