import { MigrationInterface, QueryRunner } from "typeorm";

// NETFLOW_MAX_CONVERSATIONS (Settings -> Application -> NetFlow): the
// collector stores only this many largest conversations per 5-minute interval
// in netflow_agg_conversations, to limit the number of rows written on large
// environments.
export class NetflowMaxConversations1792000000000 implements MigrationInterface {
  name = 'NetflowMaxConversations1792000000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`INSERT INTO public.settings (key, value) VALUES ('NETFLOW_MAX_CONVERSATIONS', '250') ON CONFLICT (key) DO NOTHING`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM public.settings WHERE key = 'NETFLOW_MAX_CONVERSATIONS'`);
  }
}
