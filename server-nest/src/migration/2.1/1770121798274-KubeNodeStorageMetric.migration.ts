import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class KubeNodeStorageMetric1770121798274 implements MigrationInterface {
  name = 'KubeNodeStorageMetric1770121798274';

  hwTypes = ['kubernetes', 'tanzu', 'openshift'];

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const hwType of this.hwTypes) {
      await DatabaseHelper.renamePerfColumn(`metrics_${hwType}_node`, 'tmp0', 'ephemeral_storage_capacity', queryRunner);
      await DatabaseHelper.renamePerfColumn(`metrics_${hwType}_node`, 'tmp1', 'ephemeral_storage_capacity_usage', queryRunner);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const hwType of this.hwTypes) {
      await DatabaseHelper.renamePerfColumn(`metrics_${hwType}_node`, 'ephemeral_storage_capacity', 'tmp0', queryRunner);
      await DatabaseHelper.renamePerfColumn(`metrics_${hwType}_node`, 'ephemeral_storage_capacity_usage', 'tmp1', queryRunner);
    }
  }

}