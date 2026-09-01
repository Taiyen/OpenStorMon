import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OracleVmMemMetric1712296956329 implements MigrationInterface {
  name = 'OracleVmMemMetric1712296956329'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclevm_server', 'tmp0', 'total_mem', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclevm_server', 'total_mem', 'tmp0', queryRunner);
  }
  
}