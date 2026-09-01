import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";



export class PurebladeFsCapacityEnha1768079333669 implements MigrationInterface {
  name = 'PurebladeFsCapacityEnha1768079333669'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_fs', 'tmp0', 'snapshot_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_fs', 'tmp1', 'physical_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_fs', 'tmp2', 'physical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_fs', 'tmp3', 'data_reduction_ratio', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_fs', 'snapshot_capacity_used', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_fs', 'physical_capacity_total', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_fs', 'physical_capacity_used', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pureblade_fs', 'data_reduction_ratio', 'tmp3', queryRunner);
  }
  
}