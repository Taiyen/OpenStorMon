import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * Storwize / FlashSystem mdisk capacity metrics.
 *
 * svcconfig.pl has always collected the capacity of every mdisk (svcinfo lsmdisk -bytes),
 * but SWIZ.pm only sent capacity_total as a configuration property - the physical capacity
 * of FCM / hw-compressed arrays (physical_free_capacity) was not visible anywhere. The
 * collector now writes it as a time series, so it can be graphed and alerted on.
 *
 * Naming follows metrics_swiz_pool, where capacity_* is the physical capacity. Only the physical
 * capacity is stored; the logical (extent) capacity stays a configuration property.
 *
 * The first 4 of the 8 pre-allocated tmp columns (tmp0 .. tmp3) are taken by renaming, no data
 * rewrite; tmp4 .. tmp7 stay in reserve.
 * None of the columns appears in classDefinedAutomaticMax, so no _max counterpart is needed.
 * Safe to re-run: renamePerfColumn is a no-op unless the source exists and the target does not.
 */
export class SwizMdiskCapacity1792100000000 implements MigrationInterface {
  name = 'SwizMdiskCapacity1792100000000'

  private static readonly TABLE = 'metrics_swiz_mdisk';

  private static readonly COLUMNS = [
    'capacity_total',
    'capacity_free',
    'capacity_used',
    'capacity_used_percent',
  ];

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [i, column] of SwizMdiskCapacity1792100000000.COLUMNS.entries()) {
      await DatabaseHelper.renamePerfColumn(SwizMdiskCapacity1792100000000.TABLE, `tmp${i}`, column, queryRunner);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [i, column] of SwizMdiskCapacity1792100000000.COLUMNS.entries()) {
      await DatabaseHelper.renamePerfColumn(SwizMdiskCapacity1792100000000.TABLE, column, `tmp${i}`, queryRunner);
    }
  }
}
