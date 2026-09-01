import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class NvidiaGpuMemoryActivity1781700000002 implements MigrationInterface {
  name = 'NvidiaGpuMemoryActivity1781700000002'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn(
      'metrics_nvidia_gpu',
      'tmp2',
      'memory_activity',
      queryRunner
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn(
      'metrics_nvidia_gpu',
      'memory_activity',
      'tmp2',
      queryRunner
    );
  }
}
