import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class LinuxPsi1768554481806 implements MigrationInterface {
  name = 'LinuxPsi1768554481806'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp7', 'psi_cpu_full', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp8', 'psi_cpu_some', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp9', 'psi_io_full', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp10', 'psi_io_some', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp11', 'psi_memory_full', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp12', 'psi_memory_some', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'psi_cpu_full', 'tmp7', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'psi_cpu_some', 'tmp8', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'psi_io_full', 'tmp9', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'psi_io_some', 'tmp10', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'psi_memory_full', 'tmp11', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'psi_memory_some', 'tmp12', queryRunner);        
  }
  
}