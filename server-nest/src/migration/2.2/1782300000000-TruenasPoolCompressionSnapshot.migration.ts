import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * Core (truenas) pool plots Compression / Compression Saving / Snapshot Capacity and
 * the Perl collector already emits them onto the pool, but metrics_truenas_pool had no
 * columns to store them (parity gap vs truenascale introduced by the volume split).
 * Rename three spare tmp slots instead of ADD COLUMN so it propagates through the
 * hypertable and every continuous aggregate via catalog updates only.
 */
export class TruenasPoolCompressionSnapshot1782300000000 implements MigrationInterface {
  name = 'TruenasPoolCompressionSnapshot1782300000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'tmp3', 'compression_ratio', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'tmp4', 'compression_saving', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'tmp5', 'snapshot_capacity_used', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'snapshot_capacity_used', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'compression_saving', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'compression_ratio', 'tmp3', queryRunner);
  }
}
