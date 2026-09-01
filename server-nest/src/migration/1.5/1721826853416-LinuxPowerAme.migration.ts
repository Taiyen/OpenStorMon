import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class LinuxPowerAme1721826853416 implements MigrationInterface {
  name = 'LinuxPowerAme1721826853416'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'tmp2', 'ame_compres', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'tmp3', 'ame_deficit', queryRunner);
	await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'tmp4', 'ame_ratio', queryRunner);
    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'ame_compres', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'ame_deficit', 'tmp3', queryRunner);
	await DatabaseHelper.renamePerfColumn('metrics_linux_server', 'ame_ratio', 'tmp4', queryRunner);
    
  }

}

