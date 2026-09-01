import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class linuxAddMemoryUtil1714477521899 implements MigrationInterface {
  name = 'linuxAddMemoryUtil1714477521899'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'tmp1', 'mem_util', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'mem_util', 'tmp1', queryRunner);
  }
  
}