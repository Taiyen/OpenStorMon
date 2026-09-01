import {MigrationInterface, QueryRunner} from "typeorm";
import {DatabaseHelper} from "@xormon/config/DatabaseHelper";

export class truenas_add_block_size1740476434038 implements MigrationInterface {
    name = 'truenas_add_block_size1740476434038'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'tmp0', 'block_size_b', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'tmp1', 'block_size_r_b', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'tmp2', 'block_size_w_b', queryRunner);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'block_size_b', 'tmp0', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'block_size_r_b', 'tmp1', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_truenas_pool', 'block_size_w_b', 'tmp2', queryRunner);
    }

}
