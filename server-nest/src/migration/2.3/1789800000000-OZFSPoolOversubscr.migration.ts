import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OZFSPoolOversubscr1789800000000 implements MigrationInterface {
  name = 'OZFSPoolOversubscr1789800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_pool', 'tmp1', 'capacity_oversubscr', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_pool', 'capacity_data', 'capacity_used_data', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_volume', 'tmp0', 'capacity_free', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_volume', 'capacity_free', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_pool', 'capacity_used_data', 'capacity_data', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_pool', 'capacity_oversubscr', 'tmp1', queryRunner);
  }
}
