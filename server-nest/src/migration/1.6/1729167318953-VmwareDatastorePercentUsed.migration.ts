import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VmwareDatastorePercentUsed1729167318953 implements MigrationInterface {
  name = 'VmwareDatastorePercentUsed1729167318953'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
   await DatabaseHelper.renamePerfColumn('metrics_vmware_datastore', 'tmp0', 'disk_percent_used', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
   await DatabaseHelper.renamePerfColumn('metrics_vmware_datastore', 'disk_percent_used', 'tmp0', queryRunner); 
  }
  
}
