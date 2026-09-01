import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VmwareVmSnapshotsSize1752234423179 implements MigrationInterface {
  name = 'VmwareVmSnapshotsSize1752234423179'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_vm', 'tmp2', 'total_snapshots_size', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_vm', 'total_snapshots_size', 'tmp2', queryRunner);    
  }
  
}


