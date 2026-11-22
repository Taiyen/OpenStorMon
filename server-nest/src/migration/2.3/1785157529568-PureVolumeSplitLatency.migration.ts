import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class PureVolumeSplitLatency1785157529568 implements MigrationInterface {
  name = 'PureVolumeSplitLatency1785157529568';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp2', 'san_resp_t_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp3', 'san_local_resp_t_w', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp4', 'san_mirrored_resp_t_w', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp5', 'service_resp_t_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp6', 'service_local_resp_t_w', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp7', 'service_mirrored_resp_t_w', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp8', 'queue_resp_t_r', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp9', 'queue_local_resp_t_w', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp10', 'queue_mirrored_resp_t_w', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'tmp11', 'san_resp_t_w', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'san_resp_t_r', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'san_local_resp_t_w', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'san_mirrored_resp_t_w', 'tmp4', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'service_resp_t_r', 'tmp5', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'service_local_resp_t_w', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'service_mirrored_resp_t_w', 'tmp7', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'queue_resp_t_r', 'tmp8', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'queue_local_resp_t_w', 'tmp9', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'queue_mirrored_resp_t_w', 'tmp10', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_pure_volume', 'san_resp_t_w', 'tmp11', queryRunner);
  }

}