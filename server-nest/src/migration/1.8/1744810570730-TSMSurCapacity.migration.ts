import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class TSMSurCapacity1744810570730 implements MigrationInterface {
  name = 'TSMSurCapacity1744810570730';
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_device', 'tmp0', 'totalsurocc', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_device', 'tmp1', 'totalsurretocc', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_device', 'tmp2', 'frontend_cap', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_device', 'totalsurocc', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_device', 'totalsurretocc', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ibmtsm_device', 'frontend_cap', 'tmp2', queryRunner);
  }
}