import { TaskStatus } from '@xormon/common/constants/taskQueue.constants';
import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn } from 'typeorm';

@Entity({ name: 'task_queue', synchronize: false, schema: "queue" })
export class TaskQueue {
  @PrimaryGeneratedColumn()
  id: string;

  @Column()
  type: string;

  @Column({type: "jsonb"})
  payload?;

  @Column()
  status: TaskStatus;

  @Column()
  number_of_items?: number;

  @Column()
  priority: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @Column({ type: 'timestamp with time zone' })
  scheduled_for?: Date;

  @Column({ type: 'timestamp with time zone' })
  started_at?: Date;

  @Column({ type: 'timestamp with time zone' })
  completed_at?: Date;
}
