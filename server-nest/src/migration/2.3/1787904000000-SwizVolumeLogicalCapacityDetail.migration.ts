import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class SwizVolumeLogicalCapacityDetail1787904000000 implements MigrationInterface {
  name = 'SwizVolumeLogicalCapacityDetail1787904000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume', 'tmp5', 'logical_capacity_provisioned', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume', 'tmp6', 'logical_capacity_real', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume', 'tmp7', 'thin_saving_bytes', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume', 'tmp8', 'logical_capacity_used_before_reduction', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume', 'logical_capacity_provisioned', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume', 'logical_capacity_real', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume', 'thin_saving_bytes', 'tmp7', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_swiz_volume', 'logical_capacity_used_before_reduction', 'tmp8', queryRunner);
  }
}
