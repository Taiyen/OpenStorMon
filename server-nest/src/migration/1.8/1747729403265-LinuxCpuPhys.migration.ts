import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class LinuxCpuPhys1747729403265 implements MigrationInterface {
  name = 'LinuxCpuPhys1747729403265'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'wtsize', 'cpu_physical', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'cpu_physical', 'wtsize', queryRunner);
  }
  
}