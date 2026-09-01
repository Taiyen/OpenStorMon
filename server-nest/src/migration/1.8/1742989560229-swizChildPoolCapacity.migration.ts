import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class swizChildPoolCapacity1742989560229 implements MigrationInterface {
  name = 'swizChildPoolCapacity1742989560229'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_swiz_pool', 'tmp0', 'raw_child_pool_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_pool', 'tmp1', 'format_child_pool_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_child_pool', 'tmp0', 'raw_child_pool_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_child_pool', 'tmp1', 'format_child_pool_capacity_used', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_swiz_pool', 'raw_child_pool_capacity_used', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_pool', 'format_child_pool_capacity_used', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_child_pool', 'tmp0', 'raw_child_pool_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_child_pool', 'tmp1', 'format_child_pool_capacity_used', queryRunner);
  }
  
}
