import { MigrationInterface, QueryRunner } from "typeorm";

export class lorenzoDeviceRedo1723198137488 implements MigrationInterface {
  name = 'lorenzoDeviceRedo1723198137488'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: { hostcfg_id: string; data: any; }[] = await queryRunner.query(
      `SELECT hostcfg_id, data FROM hostcfg WHERE data->>'device' = 'IBM__FLASHSYSTEM_5/7/9XXX'`
    );

    for (const row of rows) {
      row.data.device = 'IBM_FS_5K_7K_9K';
      await queryRunner.query(
        `UPDATE hostcfg SET data = $1 WHERE hostcfg_id = $2`,
        [JSON.stringify(row.data), row.hostcfg_id]
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}