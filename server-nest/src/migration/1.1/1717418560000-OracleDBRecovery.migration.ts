import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OracleDBRecovery1717418560000 implements MigrationInterface {
  name = 'OracleDBRecovery1717418560000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'tmp0', 'recoveryused', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'tmp1', 'recoverysize', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'recoveryused', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'recoverysize', 'tmp1', queryRunner);
  }
  
}