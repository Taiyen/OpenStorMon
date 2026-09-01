import { MigrationInterface, QueryRunner } from "typeorm";

export class DatastoreVMFilterFuture1783495686000 implements MigrationInterface {
  name = 'DatastoreVMFilterFuture1783495686000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (await queryRunner.hasTable(`metrics.metrics_vmware_datastore_vm`)) {
      await queryRunner.query(`truncate table metrics.metrics_vmware_datastore_vm;`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
  }
}