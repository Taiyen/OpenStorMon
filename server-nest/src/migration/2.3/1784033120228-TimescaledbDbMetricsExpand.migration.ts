import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";


export class TimescaledbDbMetricsExpand1784033120228 implements MigrationInterface {
  name = 'TimescaledbDbMetricsExpand1784033120228';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.deletePerfTable("metrics_timescaledb_db", queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}
