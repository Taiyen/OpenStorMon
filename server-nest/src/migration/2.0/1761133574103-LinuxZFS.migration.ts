import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";


export class LinuxZFS1761133574103 implements MigrationInterface {
  name = 'LinuxZFS1761133574103'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp0', 'hit_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp1', 'ioh_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp2', 'miss_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp3', 'l2hit_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp4', 'l2miss_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp5', 'l2miss_pref', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'hit_percent', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'ioh_percent', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'miss_percent', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'l2hit_percent', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'l2miss_percent', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'l2miss_pref', 'tmp5', queryRunner);
  }
  
}