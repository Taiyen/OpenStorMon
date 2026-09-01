import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class NvidiaGpuMemoryReserved1781700000000 implements MigrationInterface {
  name = 'NvidiaGpuMemoryReserved1781700000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn(
      'metrics_nvidia_gpu',
      'tmp0',
      'memory_reserved',
      queryRunner
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn(
      'metrics_nvidia_gpu',
      'memory_reserved',
      'tmp0',
      queryRunner
    );
  }
}
