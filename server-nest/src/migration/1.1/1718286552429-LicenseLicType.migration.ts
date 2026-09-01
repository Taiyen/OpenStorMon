import { MigrationInterface, QueryRunner } from "typeorm";

export class LicenseLicType1718286552429 implements MigrationInterface {
  name = 'LicenseLicType1718286552429'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hostcfgs: { hostcfg_id: string; hw_type: string; data: any }[] = await queryRunner.query(
      `SELECT hostcfg_id, hw_type, data FROM hostcfg WHERE hw_type IN ('power', 'oracledb')`
    );

    for (const hostcfg of hostcfgs) {
      const data = hostcfg.data;
      let changed = false;

      if (hostcfg.hw_type === 'power') {
        if (!data.type) {
          data.type = 'HMC';
          data.licType = 'HMC';
          changed = true;
        }
      } else if (hostcfg.hw_type === 'oracledb') {
        if (data.type === 'Standalone' || data.type === 'Multitenant') {
          data.licType = 'nonRAC';
          changed = true;
        } else if (data.type === 'RAC' || data.type === 'RACMultitenant') {
          data.licType = 'RAC';
          changed = true;
        }
      }

      if (changed) {
        await queryRunner.query(
          `UPDATE hostcfg SET data = $1 WHERE hostcfg_id = $2`,
          [JSON.stringify(data), hostcfg.hostcfg_id]
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {}

}