import { MigrationInterface, QueryRunner } from "typeorm";
import {DatabaseHelper} from "@xormon/config/DatabaseHelper";

export class NetappBlockSizes1748346029525 implements MigrationInterface {
    name = 'NetappBlockSizes1748346029525'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'tmp0', 'block_size', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'tmp1', 'block_size_r', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'tmp2', 'block_size_w', queryRunner);

        await DatabaseHelper.renamePerfColumn('metrics_netapp_pool', 'tmp0', 'block_size', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_netapp_pool', 'tmp1', 'block_size_r', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_netapp_pool', 'tmp2', 'block_size_w', queryRunner);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'block_size', 'tmp0', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'block_size_r', 'tmp1', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_netapp_volume', 'block_size_w', 'tmp2', queryRunner);

        await DatabaseHelper.renamePerfColumn('metrics_netapp_pool', 'block_size', 'tmp0', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_netapp_pool', 'block_size_r', 'tmp1', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_netapp_pool', 'block_size_w', 'tmp2', queryRunner);

    }


}
