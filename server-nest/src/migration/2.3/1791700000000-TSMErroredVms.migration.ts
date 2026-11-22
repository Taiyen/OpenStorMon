import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class TSMErroredVms1791700000000 implements MigrationInterface {
  name = 'TSMErroredVms1791700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_node', 'tmp1', 'vms_errored', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_device', 'tmp3', 'vms_errored', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_node', 'vms_errored', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_device', 'vms_errored', 'tmp3', queryRunner);
  }
}
