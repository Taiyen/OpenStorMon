import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class CPUUtilChassis1756466790764 implements MigrationInterface {
  name = 'CPUUtilChassis1756466790764'

  hwtypes = [
    "hpeilo",
    "didrac",
    "lxclarity",
  ]
  columns = {
    "tmp0": "cpu",
    "tmp1": "io",
    "tmp2": "mem",
    "tmp3": "sys",
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const hwtype of this.hwtypes) {
      for (const tmp in this.columns) {
        const target = this.columns[tmp];
        await DatabaseHelper.renamePerfColumn(`metrics_${hwtype}_chassis`, tmp, target, queryRunner);
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const hwtype of this.hwtypes) {
      for (const tmp in this.columns) {
        const target = this.columns[tmp];
        await DatabaseHelper.renamePerfColumn(`metrics_${hwtype}_chassis`, target, tmp, queryRunner);
      }
    }
  }

}