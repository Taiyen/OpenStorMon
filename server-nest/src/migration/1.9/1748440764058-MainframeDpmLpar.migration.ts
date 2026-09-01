import { MigrationInterface, QueryRunner } from "typeorm";
import {DatabaseHelper} from "@xormon/config/DatabaseHelper";

export class MainframeDpmLpar1748440764058 implements MigrationInterface {
  name = 'MainframeDpmLpar1748440764058'
  
    public async up(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_lpar', 'tmp0', 'network_usage', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_lpar', 'tmp1', 'storage_usage', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_lpar', 'tmp2', 'accelerator_usage', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_lpar', 'tmp3', 'crypto_usage', queryRunner);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_lpar', 'network_usage', 'tmp0', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_lpar', 'storage_usage', 'tmp1', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_lpar', 'accelerator_usage', 'tmp2', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_mainframe_lpar', 'crypto_usage', 'tmp3', queryRunner);
    }

}