import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";


export class cpu_queue_perc1763628558668 implements MigrationInterface {
  name = 'cpu_queue_perc1763628558668'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'tmp6', 'load_avrg_perc', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_solaris_osagent', 'tmp0', 'load_avrg_perc', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_solaris_osagent_zone', 'tmp0', 'load_avrg_perc', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_server_1', 'load_avrg_perc', 'tmp6', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_solaris_osagent', 'load_avrg_perc', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_solaris_osagent_zone', 'load_avrg_perc', 'tmp0', queryRunner);
  }
  
}