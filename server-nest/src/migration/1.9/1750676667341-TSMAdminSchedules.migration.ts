import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class TSMAdminSchedules1750676667341 implements MigrationInterface {
  name = 'TSMAdminSchedules1750676667341'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_node', 'tmp0', 'admin_schedule_errored', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_node', 'schedule_failed', 'schedule_errored', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_node', 'admin_schedule_errored', 'tmp0', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_node', 'schedule_errored', 'schedule_failed', queryRunner);
  }
  
}