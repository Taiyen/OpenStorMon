import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * GPFS perf column changes, all by renaming - no data rewrite, propagates through
 * the continuous aggregates. None of the columns involved appear in
 * classDefinedAutomaticMax for their subsystem, so no _max counterpart is needed.
 *
 * 1) Three metrics were missing the column they were always written to:
 *    - drive.capacity_used_percent: the collector already computed it
 *      (aggregate_perf_data_pool_drive) but there was no column, so the value was
 *      dropped every cycle while the Capacity Used graph stayed empty. pool has the
 *      column, drive did not.
 *    - filesystem.capacity_used_percent: same empty graph, missing on both sides -
 *      the computation was added to aggregate_perf_data_fs alongside this.
 *    - node.resp_t: the single page has a Disk Latency tab bound to resp_t, which was
 *      neither stored nor computed. aggregate_perf_data_node now derives it as
 *      (wait_read + wait_write) / (disk_read_io + disk_write_io).
 *    Each takes the pre-allocated tmp0 slot; the entities move to tmpColumns [1, 15].
 *
 * 2) The network byte columns had their names swapped relative to their contents.
 *    STOR2RRD (bin/gpfsperf.pl) named the pair port_write / port_read, following the
 *    storage convention that what the node receives is a client write and what it
 *    sends is a client read. NG kept the API bindings but renamed them to network_tx /
 *    network_rx, which inverts the meaning: network_tx was fed from netdev_bytes_r
 *    (bytes received). Storage.metrics labels them Out and In, so the node Network
 *    page showed incoming traffic as Out.
 *
 *    The names are swapped rather than the data, so each series keeps its history and
 *    only gains a name that matches it; rebinding the collector alone would leave one
 *    column holding received bytes before the deploy and sent bytes after. Gpfs.pm
 *    swaps the two api values in the same change so new rows stay consistent.
 *    Renaming A to B and B to A needs a scratch name in between, because
 *    renamePerfColumn refuses a target that already exists.
 *
 * Both steps are safe to re-run: renamePerfColumn is a no-op unless the source column
 * exists and the target does not. The swap in step 2 is the exception - it is its own
 * inverse, so it must not be applied twice.
 */
export class GpfsPerfColumns1789100000000 implements MigrationInterface {
  name = 'GpfsPerfColumns1789100000000'

  private static readonly NETWORK_TABLES = [
    'metrics_gpfs_node',
    'metrics_gpfs_system',
    'metrics_gpfs_device',
  ];

  private static readonly SCRATCH = 'network_swap_tmp';

  private static async swapNetwork(queryRunner: QueryRunner): Promise<void> {
    const scratch = GpfsPerfColumns1789100000000.SCRATCH;
    for (const table of GpfsPerfColumns1789100000000.NETWORK_TABLES) {
      await DatabaseHelper.renamePerfColumn(table, 'network_tx', scratch, queryRunner);
      await DatabaseHelper.renamePerfColumn(table, 'network_rx', 'network_tx', queryRunner);
      await DatabaseHelper.renamePerfColumn(table, scratch, 'network_rx', queryRunner);
    }
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_gpfs_drive', 'tmp0', 'capacity_used_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_gpfs_filesystem', 'tmp0', 'capacity_used_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_gpfs_node', 'tmp0', 'resp_t', queryRunner);

    await GpfsPerfColumns1789100000000.swapNetwork(queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // the network swap is its own inverse
    await GpfsPerfColumns1789100000000.swapNetwork(queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_gpfs_node', 'resp_t', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_gpfs_filesystem', 'capacity_used_percent', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_gpfs_drive', 'capacity_used_percent', 'tmp0', queryRunner);
  }
}
