import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class CompellentPoolDeviceBackendMetric1732096215453 implements MigrationInterface {
  name = 'CompellentPoolDeviceBackendMetric1732096215453'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'tmp0', 'read_io_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'tmp1', 'write_io_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'tmp2', 'io_rate_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'tmp3', 'read_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'tmp4', 'write_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'tmp5', 'data_rate_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'tmp0', 'read_io_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'tmp1', 'write_io_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'tmp2', 'io_rate_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'tmp3', 'read_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'tmp4', 'write_b', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'tmp5', 'data_rate_b', queryRunner);
    


  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'read_io_b', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'write_io_b', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'io_rate_b', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'read_b', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'write_b', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_device', 'data_rate_b', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'read_io_b', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'write_io_b', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'io_rate_b', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'read_b', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'write_b', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'data_rate_b', 'tmp5', queryRunner);
    
    
    
  }
  
}