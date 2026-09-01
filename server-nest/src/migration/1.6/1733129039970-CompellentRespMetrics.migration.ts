import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class CompellentRespMetrics1733129039970 implements MigrationInterface {
  name = 'CompellentRespMetrics1733129039970'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_compellent_host', 'resp_t_xfer', 'xfer_resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_host', 'resp_t_qos', 'qos_resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_volume', 'resp_t_xfer', 'xfer_resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_volume', 'resp_t_qos', 'qos_resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_volume_folder', 'resp_t_xfer', 'xfer_resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_volume_folder', 'resp_t_qos', 'qos_resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'resp_t_xfer', 'xfer_resp_t', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'resp_t_qos', 'qos_resp_t', queryRunner);

  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_compellent_host', 'xfer_resp_t', 'resp_t_xfer', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_host', 'qos_resp_t', 'resp_t_qos', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_volume', 'xfer_resp_t', 'resp_t_xfer', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_volume', 'qos_resp_t', 'resp_t_qos', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_volume_folder', 'xfer_resp_t', 'resp_t_xfer', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_volume_folder', 'qos_resp_t', 'resp_t_qos', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'xfer_resp_t', 'resp_t_xfer', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_compellent_pool', 'qos_resp_t', 'resp_t_qos', queryRunner);
    
  }
  
}