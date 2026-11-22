import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * Core (truenas) system Memory graph stacks the FreeBSD page queues + a total line.
 * physmem (total) exceeds the sum of the queues by a few % (buffers / reserved pages),
 * leaving a visible gap under the total line. Add a computed `memory_other` bucket
 * (total - accounted) so the stack reaches total. Rename a spare tmp slot rather than
 * ADD COLUMN so it propagates through the hypertable and aggregates via catalog only.
 */
export class TruenasSystemMemoryOther1782400000000 implements MigrationInterface {
  name = 'TruenasSystemMemoryOther1782400000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_truenas_system', 'tmp0', 'memory_other', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_truenas_system', 'memory_other', 'tmp0', queryRunner);
  }
}
