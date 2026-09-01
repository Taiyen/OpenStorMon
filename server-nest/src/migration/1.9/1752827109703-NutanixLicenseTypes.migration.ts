import { MigrationInterface, QueryRunner } from "typeorm";

export class NutanixLicenseTypes1752827109703 implements MigrationInterface {
  name = 'NutanixLicenseTypes1752827109703'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: { hostcfg_id: string; data: any }[] = await queryRunner.query(
      `SELECT hostcfg_id, data FROM hostcfg WHERE hw_type = 'nutanix'`
    );

    for (const row of rows) {
      if (!row.data.licType) {
        let changed = false;

        if (row.data.type === 'element' || row.data.type === 'element_old') {
          row.data.licType = 'element';
          changed = true;
        } else if (row.data.type === 'central') {
          row.data.licType = 'central';
          changed = true;
        }

        if (changed) {
          await queryRunner.query(
            `UPDATE hostcfg SET data = $1 WHERE hostcfg_id = $2`,
            [JSON.stringify(row.data), row.hostcfg_id]
          );
        }
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}