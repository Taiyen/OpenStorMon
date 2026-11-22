import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OracledbSessionMetrics1784100000000 implements MigrationInterface {
  name = 'OracledbSessionMetrics1784100000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'tmp2', 'sessions_blocked',        queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'tmp3', 'blocked_seconds_max',     queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'tmp4', 'active_seconds_max',      queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'tmp5', 'transaction_seconds_max', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'transaction_seconds_max', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'active_seconds_max',      'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'blocked_seconds_max',     'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'sessions_blocked',        'tmp2', queryRunner);
  }
}
