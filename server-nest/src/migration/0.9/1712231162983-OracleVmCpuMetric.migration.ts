import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OracleVmCpuMetric1712231162983 implements MigrationInterface {
  name = 'OracleVmCpuMetric1712231162983'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclevm_vm', 'tmp0', 'cpu_cores', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oraclevm_server', 'count_cpu', 'cpu_count', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oraclevm_server', 'count_cores', 'cpu_cores', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclevm_vm', 'cpu_cores', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oraclevm_server', 'cpu_count', 'count_cpu', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oraclevm_server', 'cpu_cores', 'count_cores', queryRunner);
  }

}