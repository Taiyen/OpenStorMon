import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class XenserverStorageCapacityFreeMetric1778675890835 implements MigrationInterface {
  name = 'XenserverStorageCapacityFreeMetric1778675890835'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn(
      'metrics_xenserver_storage',
      'tmp3',
      'physical_capacity_free',
      queryRunner
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn(
      'metrics_xenserver_storage',
      'physical_capacity_free',
      'tmp3',
      queryRunner
    );
  }
}