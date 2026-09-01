import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";


export class PurePodReplicationMetric1770637995220 implements MigrationInterface {
  name = 'PurePodReplicationMetric1770637995220';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'tmp2', 'replication_lag', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'tmp3', 'replication_in', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'tmp4', 'replication_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'tmp5', 'replication_total', queryRunner);


  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'replication_lag', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'replication_in', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'replication_out', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_pod', 'replication_total', 'tmp5', queryRunner);

  }

}