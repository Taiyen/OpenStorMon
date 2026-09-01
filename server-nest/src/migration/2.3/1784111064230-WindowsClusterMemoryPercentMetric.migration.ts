import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class WindowsClusterMemoryPercentMetric1784111064230 implements MigrationInterface {
  name = 'WindowsClusterMemoryPercentMetric1784111064230'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_windows_cluster', 'tmp0', 'memory_percent', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_windows_cluster', 'memory_percent', 'tmp0', queryRunner);    
  }
  
}

