import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class DatastoreVmProvisionedUsed1723812646900 implements MigrationInterface {
  name = 'DatastoreVmProvisionedUsed1723812646900'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_datastore_vm', 'tmp0', 'provisioned_space', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vmware_datastore_vm', 'tmp1', 'used_space', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_datastore_vm', 'provisioned_space', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vmware_datastore_vm', 'used_space', 'tmp1', queryRunner);
  }
  
}

