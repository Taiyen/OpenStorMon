import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper"

export class LinuxStolen1713794396146 implements MigrationInterface {
  name = 'LinuxStolen1713794396146'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'tmp0', 'st_cpu', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'st_cpu', 'tmp0', queryRunner);
  }
  
}
