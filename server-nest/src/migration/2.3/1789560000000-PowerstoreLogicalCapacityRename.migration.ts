import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class PowerstoreLogicalCapacityRename1789560000000 implements MigrationInterface {
  name = 'PowerstoreLogicalCapacityRename1789560000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // volume: release the empty physical columns, then move the logical history into them
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_volume', 'capacity_used', 'tmp12', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_volume', 'capacity_free', 'tmp13', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_volume', 'virtual_capacity_used', 'capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_volume', 'virtual_capacity_free', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_volume', 'virtual_capacity_total', 'logical_capacity_total', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_powerstore_pool', 'virtual_capacity_used', 'logical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_pool', 'virtual_capacity_free', 'logical_capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_pool', 'virtual_capacity_total', 'logical_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_pool', 'tmp0', 'virtual_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_pool', 'tmp1', 'logical_capacity_used_percent', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_powerstore_cluster', 'virtual_capacity_used', 'logical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_cluster', 'virtual_capacity_free', 'logical_capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_cluster', 'virtual_capacity_total', 'logical_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_cluster', 'tmp0', 'virtual_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_cluster', 'tmp1', 'logical_capacity_used_percent', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_powerstore_device', 'tmp0', 'virtual_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_device', 'tmp1', 'logical_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_device', 'tmp2', 'logical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_device', 'tmp3', 'logical_capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_device', 'tmp4', 'logical_capacity_used_percent', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_device', 'logical_capacity_used_percent', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_device', 'logical_capacity_free', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_device', 'logical_capacity_used', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_device', 'logical_capacity_total', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_device', 'virtual_capacity_total', 'tmp0', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_powerstore_cluster', 'logical_capacity_used_percent', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_cluster', 'virtual_capacity_total', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_cluster', 'logical_capacity_total', 'virtual_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_cluster', 'logical_capacity_free', 'virtual_capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_cluster', 'logical_capacity_used', 'virtual_capacity_used', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_powerstore_pool', 'logical_capacity_used_percent', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_pool', 'virtual_capacity_total', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_pool', 'logical_capacity_total', 'virtual_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_pool', 'logical_capacity_free', 'virtual_capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_pool', 'logical_capacity_used', 'virtual_capacity_used', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_powerstore_volume', 'logical_capacity_total', 'virtual_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_volume', 'capacity_free', 'virtual_capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_volume', 'capacity_used', 'virtual_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_volume', 'tmp13', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_powerstore_volume', 'tmp12', 'capacity_used', queryRunner);
  }
}
