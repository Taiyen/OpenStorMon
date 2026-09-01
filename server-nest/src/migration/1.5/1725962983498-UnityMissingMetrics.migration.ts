import { MigrationInterface, QueryRunner } from "typeorm";
import {DatabaseHelper} from "@xormon/config/DatabaseHelper";

export class UnityMissingMetrics1725962983498 implements MigrationInterface {
  name = 'UnityMissingMetrics1725962983498'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'tmp0', 'cifs_read_ops', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_unity_node', 'cifs_read_ops', 'tmp0', queryRunner);
  }
  
}
