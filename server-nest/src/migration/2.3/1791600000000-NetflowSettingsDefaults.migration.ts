import { MigrationInterface, QueryRunner } from "typeorm";

// NetFlow settings (Settings -> Application -> NetFlow):
// - adds NETFLOW_ENABLED (collection on/off switch), on by default
// - raises the default minimum conversation size from 1024 B to 100 kB, to
//   keep netflow_agg_conversations small on large environments. Only the old
//   default is replaced; a value the user has changed is left alone.
// - sFlow can no longer be turned off by port 0: such a value goes back to
//   the default port.
export class NetflowSettingsDefaults1791600000000 implements MigrationInterface {
  name = 'NetflowSettingsDefaults1791600000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES
      ('NETFLOW_ENABLED', 'true'),
      ('NETFLOW_MIN_CONVERSATION_BYTES', '102400')
      ON CONFLICT (key) DO NOTHING
    `);
    await queryRunner.query(`UPDATE public.settings SET value = '102400' WHERE key = 'NETFLOW_MIN_CONVERSATION_BYTES' AND value = '1024'`);
    await queryRunner.query(`UPDATE public.settings SET value = '6343' WHERE key = 'NETFLOW_SFLOW_PORT' AND value = '0'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'NETFLOW_ENABLED'`);
    await queryRunner.query(`UPDATE public.settings SET value = '1024' WHERE key = 'NETFLOW_MIN_CONVERSATION_BYTES' AND value = '102400'`);
  }
}
