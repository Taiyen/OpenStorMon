import { MigrationInterface, QueryRunner } from "typeorm";

export class NetBackupVendorRename1776259054429 implements MigrationInterface {
  name = 'NetBackupVendorRename1776259054429'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: { hostcfg_id: string; data: any; }[] = await queryRunner.query(
      `SELECT hostcfg_id, data FROM hostcfg WHERE data->>'device' = 'VERITAS__NET_BACKUP'`
    );

    for (const row of rows) {
      row.data.device = 'COHESITY__NET_BACKUP';
      await queryRunner.query(
        `UPDATE hostcfg SET data = $1 WHERE hostcfg_id = $2`,
        [JSON.stringify(row.data), row.hostcfg_id]
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows: { hostcfg_id: string; data: any; }[] = await queryRunner.query(
      `SELECT hostcfg_id, data FROM hostcfg WHERE data->>'device' = 'COHESITY__NET_BACKUP'`
    );

    for (const row of rows) {
      row.data.device = 'VERITAS__NET_BACKUP';
      await queryRunner.query(
        `UPDATE hostcfg SET data = $1 WHERE hostcfg_id = $2`,
        [JSON.stringify(row.data), row.hostcfg_id]
      );
    }
  }

}
