import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * Unifies the Proxmox PERF table layout across two diverged client populations:
 *
 *   - the "branch" client(s) that already received the memory-metrics overhaul
 *     (tmp6/tmp7 renamed to memhost / mem_util_host / memshared / arcsize on the
 *     main tables, no snapshot_count anywhere);
 *   - "develop"/fresh clients where ProxmoxSnapshots (ts 1774527312000) renamed
 *     tmp6 -> snapshot_count on the vm/lxc main tables.
 *
 * Final target layout (same for everyone):
 *   metrics_proxmox_node: tmp6 -> memshared, tmp7 -> arcsize
 *                         (derived mem_util_host / swap_util -> metrics_proxmox_node_1)
 *   metrics_proxmox_vm:   tmp6 -> memhost, tmp7 -> mem_util_host
 *                         (snapshot_count -> overflow table metrics_proxmox_vm_1)
 *   metrics_proxmox_lxc:  tmp6 -> mem_util_host, tmp7 -> snapshot_count
 *
 * Every step uses DatabaseHelper.renamePerfColumn, which renames only when the
 * source column exists and the target does not — so the whole migration is
 * idempotent and safe to run from any of the diverged starting states. Where a
 * client had snapshot_count on a main tmp slot, it is released back to tmp so the
 * memory metric can take the slot; the abandoned snapshot_count history is
 * dev-only (the snapshots feature has not shipped to any customer). Overflow
 * tables (metrics_proxmox_vm_1, metrics_proxmox_node_1) are auto-created at
 * startup by TableGenerator from their entity definitions.
 */
export class ProxmoxMemoryAndSnapshotLayout1781200000000 implements MigrationInterface {
  name = 'ProxmoxMemoryAndSnapshotLayout1781200000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // NODE — memshared / arcsize on the main table (snapshots never touched node).
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_node', 'tmp6', 'memshared', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_node', 'tmp7', 'arcsize',   queryRunner);

    // VM — memhost(tmp6) + mem_util_host(tmp7) on the main table; snapshot_count
    // lives in the overflow table metrics_proxmox_vm_1. Release snapshot_count from
    // the main table first (no-op on the branch client which never had it there).
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_vm', 'snapshot_count', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_vm', 'tmp6', 'memhost',        queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_vm', 'tmp7', 'mem_util_host',  queryRunner);

    // LXC — mem_util_host(tmp6) + snapshot_count(tmp7) on the main table (tmp7 is
    // free in the branch layout). Release snapshot_count from tmp6 first so the
    // memory metric can take it, then re-place snapshot_count on the free tmp7.
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_lxc', 'snapshot_count', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_lxc', 'tmp6', 'mem_util_host',   queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_lxc', 'tmp7', 'snapshot_count',  queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_lxc', 'snapshot_count', 'tmp7', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_lxc', 'mem_util_host',  'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_vm',  'mem_util_host',  'tmp7', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_vm',  'memhost',        'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_node', 'arcsize',       'tmp7', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_proxmox_node', 'memshared',     'tmp6', queryRunner);
  }
}
