import { MigrationInterface, QueryRunner } from "typeorm";

// NETFLOW_MAX_TALKERS (Settings -> Application -> NetFlow): the collector
// stores only this many largest talkers per 5-minute interval, separately as
// source and as destination, in netflow_agg_talkers. Large environments wrote
// thousands of talker rows every 5 minutes.
export class NetflowMaxTalkers1792100000000 implements MigrationInterface {
  name = 'NetflowMaxTalkers1792100000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('NETFLOW_MAX_TALKERS', '500') ON CONFLICT (key) DO NOTHING`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'NETFLOW_MAX_TALKERS'`);
  }
}
