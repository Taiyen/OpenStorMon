import { MigrationInterface, QueryRunner } from "typeorm";

export class NotifyChanges1761569196296 implements MigrationInterface {
  name = 'NotifyChanges1761569196296'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION notify_new_task()
      RETURNS trigger AS $$
      BEGIN
          PERFORM pg_notify(
              'task_queue_channel',
              json_build_object(
                  'id', NEW.id,
                  'type', NEW.type,
                  'status', NEW.status,
                  'priority', NEW.priority,
                  'scheduled_for', NEW.scheduled_for,
                  'created_at', NEW.created_at
              )::text
          );
          RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS task_queue_notify ON queue.task_queue;

      CREATE TRIGGER task_queue_notify
      AFTER INSERT ON queue.task_queue
      FOR EACH ROW
      EXECUTE FUNCTION notify_new_task();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER IF EXISTS task_queue_notify ON queue.task_queue;
      DROP FUNCTION IF EXISTS notify_new_task;
    `);
  }

}