import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";


export class PurePoolVolumePodCapMetric1756205067837 implements MigrationInterface {
  name = 'PurePoolVolumePodCapMetric1756205067837'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp0', 'data_reduction_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp1', 'logical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'tmp0', 'data_reduction_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'tmp1', 'logical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pool', 'tmp0', 'data_reduction_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pool', 'tmp1', 'logical_capacity_used', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'data_reduction_ratio', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'logical_capacity_used', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'data_reduction_ratio', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'logical_capacity_used', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pool', 'data_reduction_ratio', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pool', 'logical_capacity_used', 'tmp1', queryRunner);
    
  }
  
}