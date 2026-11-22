import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * Surface the Unity write cache dirty data on the node level by renaming a
 * pre-allocated tmp column (no data rewrite, propagates through continuous
 * aggregates).
 *
 * sp.*.blockCache.global.summary.dirtyBytes was already being requested and
 * then dropped in clean_up. On OE 5.5.2 it is the only blockCache metric with
 * historical availability, so the existing Cache hit/miss graphs stay empty
 * there and this is the only cache metric such a system can show.
 */
export class UnityNodeCacheDirty1786200000000 implements MigrationInterface {
  name = 'UnityNodeCacheDirty1786200000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'tmp7', 'cache_dirty', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'cache_dirty', 'tmp7', queryRunner);
  }
}
