import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * GPFS: the subsystem 'system' (shown as "Cluster" in the UI) is renamed to 'cluster'.
 *
 * The collector keeps hashing the old name into the item_id, so item_ids stay the same and everything
 * keyed by item_id (properties, relations, health status, tags, ...) is left untouched. DatabaseHelper.renameSubsystem
 * renames the perf table metrics_gpfs_system (+ aggregates, data stay in place), the subsystems row + acl,
 * object_items, tool definitions (alerting, custom groups, reports, exports, ...) and stored page URLs
 * gpfs/system-<page> -> gpfs/cluster-<page> (dashboards, grafana, menu favorites).
 */
export class GpfsSystemToCluster1791545011180 implements MigrationInterface {
  name = 'GpfsSystemToCluster1791545011180';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renameSubsystem('gpfs', 'system', 'cluster', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renameSubsystem('gpfs', 'cluster', 'system', queryRunner);
  }
}
