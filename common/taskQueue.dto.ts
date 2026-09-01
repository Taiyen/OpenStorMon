
export class TaskQueueDTO {
  id: string;
  task_queue: string;
  payload?;
  status: string;
  number_of_items?: number;
  priority: number;
  scheduled_for?: Date;
  started_at?: Date;
  completed_at?: Date;
}
