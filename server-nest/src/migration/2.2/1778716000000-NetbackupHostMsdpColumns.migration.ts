import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * NetBackup host (storage server) PERF table gains three MSDP columns in
 * this release: dedup_ratio, catalog_size, catalog_files. Instead of
 * ADD COLUMN (slow on existing TimescaleDB hypertables with continuous
 * aggregates), repurpose three pre-allocated tmp slots so the rename
 * propagates instantly to the raw table and every aggregate view.
 */
export class NetbackupHostMsdpColumns1778716000000 implements MigrationInterface {
  name = 'NetbackupHostMsdpColumns1778716000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_netbackup_host', 'tmp0', 'dedup_ratio',   queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_netbackup_host', 'tmp1', 'catalog_size',  queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_netbackup_host', 'tmp2', 'catalog_files', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_netbackup_host', 'dedup_ratio',   'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_netbackup_host', 'catalog_size',  'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_netbackup_host', 'catalog_files', 'tmp2', queryRunner);
  }
}
