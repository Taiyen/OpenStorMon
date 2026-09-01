import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class linuxSan1715843741670 implements MigrationInterface {
  name = 'linuxSan1715843741670'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_san', 'tmp0', 'rx_power', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_san', 'tmp1', 'tx_power', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_linux_san', 'rx_power', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_linux_san', 'tx_power', 'tmp1', queryRunner);
  }
  
}