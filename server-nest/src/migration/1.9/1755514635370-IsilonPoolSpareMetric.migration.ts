import { MigrationInterface, QueryRunner } from "typeorm";
import {DatabaseHelper} from "@xormon/config/DatabaseHelper";

export class IsilonPoolSpareMetric1755514635370 implements MigrationInterface {
  name = 'IsilonPoolSpareMetric1755514635370'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_isilon_pool', 'tmp0', 'spare_capacity_total', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_isilon_pool', 'spare_capacity_total', 'tmp0', queryRunner);
  }
  
}