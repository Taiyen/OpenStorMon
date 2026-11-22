import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * Add the read/write split of the Unity file latency on the NAS and NAS pool
 * level by renaming pre-allocated tmp columns (no data rewrite, propagates
 * through continuous aggregates).
 *
 * The filesystems already report client read and write response time
 * separately (see UnityNasLatency1786000000000), this surfaces the same split
 * on the subsystems aggregated from them. The device level is left out on
 * purpose: resp_t_r / resp_t_w are listed in classDefinedAutomaticMax for the
 * device subsystem, so those columns would need a _max counterpart in every
 * continuous aggregate, which a plain column rename does not create. Unity also
 * reports no read/write latency for LUNs at all, so on a mixed block and file
 * system the device split could never cover the block part.
 */
export class UnityNasReadWriteLatency1786100000000 implements MigrationInterface {
  name = 'UnityNasReadWriteLatency1786100000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_unity_nas', 'tmp1', 'resp_t_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_nas', 'tmp2', 'resp_t_w', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_unity_naspool', 'tmp1', 'resp_t_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_naspool', 'tmp2', 'resp_t_w', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_unity_naspool', 'resp_t_w', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_naspool', 'resp_t_r', 'tmp1', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_unity_nas', 'resp_t_w', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_unity_nas', 'resp_t_r', 'tmp1', queryRunner);
  }
}
