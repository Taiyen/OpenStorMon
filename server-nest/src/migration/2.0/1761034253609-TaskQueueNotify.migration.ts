import { MigrationInterface, QueryRunner } from "typeorm";

export class TaskQueueNotify1761034253609 implements MigrationInterface {
  name = 'TaskQueueNotify1761034253609'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION notify_new_task() RETURNS trigger AS $$
      BEGIN
          PERFORM pg_notify('task_queue_channel', 'new_task');
          RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      CREATE TRIGGER task_queue_notify
      AFTER INSERT ON queue.task_queue
      FOR EACH ROW EXECUTE FUNCTION notify_new_task();
      `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS task_queue_notify ON queue.task_queue;
      DROP FUNCTION IF EXISTS notify_new_task;
    `);
  }

}