import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class NutanixVmSnapshotsSize1774537040602 implements MigrationInterface {
  name = "NutanixVmSnapshotsSize1774537040602";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_vm", "tmp0", "total_snapshots_size", queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn("metrics_nutanix_vm", "total_snapshots_size", "tmp0", queryRunner);
  }
}
