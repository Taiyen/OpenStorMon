import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";


export class PurePoolTotalReductionMetric1769426409367 implements MigrationInterface {
  name = 'PurePoolTotalReductionMetric1769426409367';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pure_pool', 'tmp2', 'total_reduction_ratio', queryRunner);


  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_pure_pool', 'total_reduction_ratio', 'tmp2', queryRunner);


  }

}