import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VmwareDatastorePercentProvisioned1759140719057 implements MigrationInterface {
  name = 'VmwareDatastorePercentProvisioned1759140719057'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_datastore', 'tmp1', 'disk_percent_provisioned', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_datastore', 'disk_percent_provisioned', 'tmp1', queryRunner);    
  }
  
}
