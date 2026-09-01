import { MigrationInterface, QueryRunner } from "typeorm";

export class UserDefaultDashboard1741086328668 implements MigrationInterface {
  name = 'UserDefaultDashboard1741086328668'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.users 
      ADD COLUMN dashboard_id uuid NULL;
    `);

    await queryRunner.query(`
      ALTER TABLE public.users ADD CONSTRAINT "FK_b42b68b79c3a5a3d8f5cf3411b5" FOREIGN KEY (dashboard_id) REFERENCES public.dashboards(dashboard_id) ON DELETE SET NULL;
    `);

    const dashboards:{dashboard_id: string, user_id: number}[] = await queryRunner.query(`SELECT * FROM public.dashboards WHERE group_id IS NULL AND "default" = true;`);
    for (const dashboard of dashboards) {
      await queryRunner.query(`UPDATE public.users SET dashboard_id = '${dashboard.dashboard_id}' WHERE user_id = ${dashboard.user_id};`);
    }

    await queryRunner.query(`
      ALTER TABLE public.dashboards 
      DROP COLUMN IF EXISTS "default";
   `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {

    await queryRunner.query(`
      ALTER TABLE public.dashboards 
      ADD COLUMN "default" bool NOT NULL DEFAULT false;
    `);

    const users = await queryRunner.query(`SELECT * FROM public.users WHERE dashboard_id IS NOT NULL;`);

    for (const user of users) {
      await queryRunner.query(`UPDATE public.dashboards SET "default" = true WHERE dashboard_id = '${user.dashboard_id}' AND group_id = null;`);
    }

    await queryRunner.query(`
      ALTER TABLE public.users 
      DROP COLUMN IF EXISTS dashboard_id;
    `);
  }
}