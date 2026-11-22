import { MigrationInterface, QueryRunner } from "typeorm";

// Defaults of the netflow-collector settings (Settings -> Application ->
// NetFlow), previously NETFLOW_* variables in .env.
export class NetflowSettings1789700000000 implements MigrationInterface {
  name = 'NetflowSettings1789700000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES
      ('NETFLOW_PORT', '2055'),
      ('NETFLOW_SFLOW_PORT', '6343'),
      ('NETFLOW_DEDUP', 'true'),
      ('NETFLOW_MIN_CONVERSATION_BYTES', '1024')
      ON CONFLICT (key) DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key IN (
      'NETFLOW_PORT',
      'NETFLOW_SFLOW_PORT',
      'NETFLOW_DEDUP',
      'NETFLOW_MIN_CONVERSATION_BYTES'
    )`);
  }
}
