import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class Ds8kCapacityRename1788566400000 implements MigrationInterface {
  name = 'Ds8kCapacityRename1788566400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // pool: rename old logical columns, then tmp0-6 → new physical/logical columns
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'capacity_total', 'logical_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'capacity_used', 'logical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'capacity_free', 'logical_capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'capacity_used_percent', 'logical_capacity_used_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'tmp0', 'capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'tmp1', 'capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'tmp2', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'tmp3', 'capacity_used_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'tmp4', 'capacity_oversubscr', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'tmp5', 'capacity_oversubscr_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'tmp6', 'compression_ratio', queryRunner);

    // volume: tmp0-6 → physical/logical capacity columns
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'tmp0', 'capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'tmp1', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'tmp2', 'capacity_used_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'tmp3', 'logical_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'tmp4', 'logical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'tmp5', 'logical_capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'tmp6', 'logical_capacity_used_percent', queryRunner);

    // volume_group: tmp0-6 → physical/logical capacity columns
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'tmp0', 'capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'tmp1', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'tmp2', 'capacity_used_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'tmp3', 'logical_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'tmp4', 'logical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'tmp5', 'logical_capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'tmp6', 'logical_capacity_used_percent', queryRunner);

    // device: rename old capacity → logical, then tmp0-3 → new physical capacity
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'capacity_total', 'logical_capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'capacity_used', 'logical_capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'capacity_free', 'logical_capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'capacity_used_percent', 'logical_capacity_used_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'tmp0', 'capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'tmp1', 'capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'tmp2', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'tmp3', 'capacity_used_percent', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // pool
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'capacity_total', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'capacity_used', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'capacity_free', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'capacity_used_percent', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'capacity_oversubscr', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'capacity_oversubscr_percent', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'compression_ratio', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'logical_capacity_used_percent', 'capacity_used_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'logical_capacity_total', 'capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'logical_capacity_used', 'capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_pool', 'logical_capacity_free', 'capacity_free', queryRunner);

    // volume
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'capacity_used', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'capacity_free', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'capacity_used_percent', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'logical_capacity_total', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'logical_capacity_used', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'logical_capacity_free', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume', 'logical_capacity_used_percent', 'tmp6', queryRunner);

    // volume_group
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'capacity_used', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'capacity_free', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'capacity_used_percent', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'logical_capacity_total', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'logical_capacity_used', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'logical_capacity_free', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_volume_group', 'logical_capacity_used_percent', 'tmp6', queryRunner);

    // device
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'capacity_total', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'capacity_used', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'capacity_free', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'capacity_used_percent', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'logical_capacity_total', 'capacity_total', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'logical_capacity_used', 'capacity_used', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'logical_capacity_free', 'capacity_free', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ds8k_device', 'logical_capacity_used_percent', 'capacity_used_percent', queryRunner);
  }
}
