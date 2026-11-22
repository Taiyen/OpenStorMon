import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * Surface Unity file (NAS) latency by renaming pre-allocated tmp columns
 * (no data rewrite, propagates through continuous aggregates):
 *   node -> SMB/NFS protocol response time (total, read, write)
 *   fs   -> client response time (total, read, write)
 *   nas / naspool -> response time aggregated from their filesystems
 *
 * Until now latency was read only from LUNs and disks, so a NAS-only Unity
 * had no latency anywhere except the drive pages.
 */
export class UnityNasLatency1786000000000 implements MigrationInterface {
  name = 'UnityNasLatency1786000000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'tmp1', 'cifs_resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'tmp2', 'cifs_resp_t_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'tmp3', 'cifs_resp_t_w', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'tmp4', 'nfs_resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'tmp5', 'nfs_resp_t_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'tmp6', 'nfs_resp_t_w', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_unity_fs', 'tmp0', 'resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_fs', 'tmp1', 'resp_t_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_fs', 'tmp2', 'resp_t_w', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_unity_nas', 'tmp0', 'resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_naspool', 'tmp0', 'resp_t', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_unity_naspool', 'resp_t', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_nas', 'resp_t', 'tmp0', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_unity_fs', 'resp_t_w', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_fs', 'resp_t_r', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_fs', 'resp_t', 'tmp0', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'nfs_resp_t_w', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'nfs_resp_t_r', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'nfs_resp_t', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'cifs_resp_t_w', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'cifs_resp_t_r', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'cifs_resp_t', 'tmp1', queryRunner);
  }
}
