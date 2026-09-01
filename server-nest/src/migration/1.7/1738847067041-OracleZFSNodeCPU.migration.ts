import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OracleZFSNodeCPU1738847067041 implements MigrationInterface {
  name = 'OracleZFSNodeCPU1738847067041'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_node', 'tmp0', 'cpu_system', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_oraclezfs_node', 'cpu_system', 'tmp0', queryRunner);
  }

}