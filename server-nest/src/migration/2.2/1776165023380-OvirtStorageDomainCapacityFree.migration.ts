import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OvirtStorageDomainCapacityFree1776165023380 implements MigrationInterface {
  name = 'OvirtStorageDomainCapacityFree1776165023380'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_storage_domain', 'tmp2', 'capacity_free', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_storage_domain', 'capacity_free', 'tmp2', queryRunner);
  }

}
