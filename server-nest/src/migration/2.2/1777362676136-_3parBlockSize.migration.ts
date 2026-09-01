import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class _3parBlockSize1777362676136 implements MigrationInterface {
  name = '_3parBlockSize1777362676136'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_3par_volume', 'tmp2', 'block_size',   queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_volume', 'tmp3', 'block_size_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_volume', 'tmp4', 'block_size_w', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool',   'tmp4', 'block_size',   queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool',   'tmp5', 'block_size_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool',   'tmp6', 'block_size_w', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier',   'tmp4', 'block_size',   queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier',   'tmp5', 'block_size_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier',   'tmp6', 'block_size_w', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'tmp4', 'block_size',   queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'tmp5', 'block_size_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'tmp6', 'block_size_w', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_3par_volume', 'block_size',   'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_volume', 'block_size_r', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_volume', 'block_size_w', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool',   'block_size',   'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool',   'block_size_r', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_pool',   'block_size_w', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier',   'block_size',   'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier',   'block_size_r', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_tier',   'block_size_w', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'block_size',   'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'block_size_r', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_3par_device', 'block_size_w', 'tmp6', queryRunner);
  }

}
