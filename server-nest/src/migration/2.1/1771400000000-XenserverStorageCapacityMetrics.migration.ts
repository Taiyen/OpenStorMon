import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class XenserverStorageCapacityMetrics1771400000000 implements MigrationInterface {
  name = 'XenserverStorageCapacityMetrics1771400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Rename tmp columns to final capacity metric names
    await DatabaseHelper.renamePerfColumn(
      'metrics_xenserver_storage',
      'tmp0',
      'physical_capacity_total',
      queryRunner
    );
    await DatabaseHelper.renamePerfColumn(
      'metrics_xenserver_storage',
      'tmp1',
      'physical_capacity_used',
      queryRunner
    );
    await DatabaseHelper.renamePerfColumn(
      'metrics_xenserver_storage',
      'tmp2',
      'physical_capacity_used_percent',
      queryRunner
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Rollback: rename final capacity metrics back to tmp columns
    await DatabaseHelper.renamePerfColumn(
      'metrics_xenserver_storage',
      'physical_capacity_total',
      'tmp0',
      queryRunner
    );
    await DatabaseHelper.renamePerfColumn(
      'metrics_xenserver_storage',
      'physical_capacity_used',
      'tmp1',
      queryRunner
    );
    await DatabaseHelper.renamePerfColumn(
      'metrics_xenserver_storage',
      'physical_capacity_used_percent',
      'tmp2',
      queryRunner
    );
  }

}
