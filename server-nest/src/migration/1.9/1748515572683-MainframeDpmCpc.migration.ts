import { MigrationInterface, QueryRunner } from "typeorm";
import {DatabaseHelper} from "@xormon/config/DatabaseHelper";

export class MainframeDpmCpc1748515572683 implements MigrationInterface {
  name = 'MainframeDpmCpc1748515572683'
  
    public async up(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_cpc', 'tmp0', 'network_usage', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_cpc', 'tmp1', 'storage_usage', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_cpc', 'tmp2', 'accelerator_usage', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_cpc', 'tmp3', 'crypto_usage', queryRunner);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_cpc', 'network_usage', 'tmp0', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_cpc', 'storage_usage', 'tmp1', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_cpc', 'accelerator_usage', 'tmp2', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_cpc', 'crypto_usage', 'tmp3', queryRunner);
    }

  
}