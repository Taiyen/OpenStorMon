import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OracledbModeMetrics1784200000000 implements MigrationInterface {
  name = 'OracledbModeMetrics1784200000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'tmp6', 'archivelog',      queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'tmp7', 'open_read_write', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'open_read_write', 'tmp7', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_oracledb_instance', 'archivelog',      'tmp6', queryRunner);
  }
}
