import { MigrationInterface, QueryRunner } from "typeorm";

export class lorenzoDeviceRedo1723198137489 implements MigrationInterface {
  name = 'lorenzoDeviceRedo1723198137489'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows: { hostcfg_id: string; data: any; }[] = await queryRunner.query(
      `SELECT hostcfg_id, data FROM hostcfg WHERE data->>'device' = 'IBM_FS_5K_7K_9K'`
    );

    for (const row of rows) {
      row.data.device = 'IBM__FS_5K_7K_9K';
      await queryRunner.query(
        `UPDATE hostcfg SET data = $1 WHERE hostcfg_id = $2`,
        [JSON.stringify(row.data), row.hostcfg_id]
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}