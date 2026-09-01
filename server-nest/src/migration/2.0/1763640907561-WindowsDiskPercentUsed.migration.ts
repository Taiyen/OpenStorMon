import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class WindowsDiskPercentUsed1763640907561 implements MigrationInterface {
  name = 'WindowsDiskPercentUsed1763640907561'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_windows_fixed_disk', 'tmp0', 'disk_percent_used', queryRunner); 
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_windows_fixed_disk', 'disk_percent_used', 'tmp0', queryRunner);
  }
  
}

