import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class NvidiaGpuPowerUsageCap1781700000001 implements MigrationInterface {
  name = 'NvidiaGpuPowerUsageCap1781700000001'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn(
      'metrics_nvidia_gpu',
      'tmp1',
      'power_usage_cap',
      queryRunner
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn(
      'metrics_nvidia_gpu',
      'power_usage_cap',
      'tmp1',
      queryRunner
    );
  }
}
