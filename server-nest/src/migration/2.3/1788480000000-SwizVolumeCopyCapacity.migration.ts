import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class SwizVolumeCopyCapacity1788480000000 implements MigrationInterface {
  name = 'SwizVolumeCopyCapacity1788480000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_copy', 'tmp0', 'capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_copy', 'tmp1', 'capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_copy', 'tmp2', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_copy', 'tmp3', 'capacity_used_percent', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_copy', 'capacity_total', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_copy', 'capacity_used', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_copy', 'capacity_free', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume_copy', 'capacity_used_percent', 'tmp3', queryRunner);
  }
}
