import { MigrationInterface, QueryRunner } from "typeorm";

export class ServerSpHostCfgChanges1759133640670 implements MigrationInterface {
  name = 'ServerSpHostCfgChanges1759133640670';

  /** Maps old keys to new keys */
  keys = {
    host: "apiHost",
    password: "apiPassword",
    username: "apiUsername",
    port: "apiPort",
    protocol: "proto",
  };

  /** device key */
  hwtypes = {
    hpeilo: "HPE__ILO",
    didrac: "DELL__IDRAC",
    lxclarity: "LENOVO__XCLARITY",
  };

  invertObject(o: Record<string, string>): Record<string, string> {
    const ret: any = {};
    for (const key in o) {
      ret[o[key]] = key;
    }
    return ret;
  }

  async getRows(queryRunner) {
    const getValues = `SELECT * FROM public.hostcfg WHERE hw_type IN (${Object.keys(this.hwtypes).map((s) => `'${s}'`).join(",")})`;
    return await queryRunner.query(getValues);
  }

  async updateRows(queryRunner, rows) {
    for (const row of rows) {
      const update = `
        UPDATE public.hostcfg
        SET data = '${row.data}'
        WHERE hostcfg_id = '${row.hostcfg_id}'
      `;
      await queryRunner.query(update);
    }
  }

  transformRows(rows, keys, device) {
    const ret = [];
    for (const row of rows) {
      console.dir({row}, {depth: null});
      const { data } = row;
      const newData: any = {};
      for (const key in data) {
        const k = keys[key] ?? key;
        newData[k] = data[key];
      }
      if (device) {
        newData.device = this.hwtypes[row.hw_type];
      } else {
        delete newData.device;
      }
      ret.push(
        {
          ...row,
          data: JSON.stringify(newData),
        }
      );
    }
    return ret;
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows = await this.getRows(queryRunner);
    const newvals = this.transformRows(rows, this.keys, true);
    await this.updateRows(queryRunner, newvals);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    const rows = await this.getRows(queryRunner);
    const invertedKeys = this.invertObject(this.keys);
    const newvals = this.transformRows(rows, invertedKeys, false);
    await this.updateRows(queryRunner, newvals);
  }
  
}