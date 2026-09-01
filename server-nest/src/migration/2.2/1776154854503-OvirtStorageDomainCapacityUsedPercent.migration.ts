import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class OvirtStorageDomainCapacityUsedPercent1776154854503 implements MigrationInterface {
  name = 'OvirtStorageDomainCapacityUsedPercent1776154854503'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_storage_domain', 'tmp1', 'capacity_used_percent', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_storage_domain', 'capacity_used_percent', 'tmp1', queryRunner);
  }

}
