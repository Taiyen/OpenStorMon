import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class QnapRaidTableRename1714646465015 implements MigrationInterface {
  name = 'QnapRaidTableRename1714646465015'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfTable('metrics_qnap_raid', 'metrics_qnap_raid_group', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfTable('metrics_qnap_raid_group', 'metrics_qnap_raid', queryRunner);
  }
  
}