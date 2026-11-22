import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class PostgresMetricsExpand1784119515791 implements MigrationInterface {
  name = 'PostgresMetricsExpand1784119515791'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'tmp0', 'checkpointwritetime', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'tmp1', 'checkpointsynctime', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'tmp2', 'frozenxidage', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'tmp3', 'oldestpreparedage', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'tmp4', 'inactiveslots', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'tmp5', 'slotretainedbytes', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'tmp6', 'archiverfailedcount', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_db', 'tmp0', 'checksumfailures', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'checkpointwritetime', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'checkpointsynctime', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'frozenxidage', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'oldestpreparedage', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'inactiveslots', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'slotretainedbytes', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_dbfolders', 'archiverfailedcount', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_postgres_db', 'checksumfailures', 'tmp0', queryRunner);
  }
}
