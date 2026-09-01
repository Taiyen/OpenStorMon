import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";



export class TSDBHWTypeTable1765959631000 implements MigrationInterface {
  name = 'TSDBHWTypeTable1765959631000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.deletePerfTable("metrics_timescaledb_schema", queryRunner);
    await DatabaseHelper.deletePerfTable("metrics_timescaledb_hw_type", queryRunner);
    await DatabaseHelper.deletePerfTable("metrics_timescaledb_subsystem", queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}