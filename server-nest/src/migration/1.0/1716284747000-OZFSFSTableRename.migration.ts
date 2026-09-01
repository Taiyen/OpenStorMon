import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OZFSFSTableRename1716284748000 implements MigrationInterface {
  name = 'OZFSFSTableRename1716284740000'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfTable('metrics_oraclezfs_filesystem', 'metrics_oraclezfs_fs', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfTable('metrics_oraclezfs_fs', 'metrics_oraclezfs_filesystem', queryRunner);
  }
  
}