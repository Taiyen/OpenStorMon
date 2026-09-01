import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class AS400ActiveJobsThreads1731324271227 implements MigrationInterface {
  name = 'AS400ActiveJobsThreads1731324271227'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'active_jobs_in_system', 'tmp8', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'active_threads_in_system', 'tmp9', queryRunner);
	await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'jobs_in_system', 'tmp10', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'tmp2', 'active_jobs_in_system', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'tmp3', 'active_threads_in_system', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'tmp4', 'jobs_in_system', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'active_jobs_in_system', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'active_threads_in_system', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'jobs_in_system', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'tmp8', 'active_jobs_in_system', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'tmp9', 'active_threads_in_system', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_as400_server', 'tmp10', 'jobs_in_system', queryRunner);
  }
  
}
