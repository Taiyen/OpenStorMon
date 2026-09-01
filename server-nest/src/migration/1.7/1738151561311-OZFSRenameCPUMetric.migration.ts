import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";


export class OZFSRenameCPUMetric1738151561311 implements MigrationInterface {
  name = 'OZFSRenameCPUMetric1738151561311'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_cpu', 'sys', 'cpu_system', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_cpu', 'cpu_system', 'sys', queryRunner);
  }
  
}