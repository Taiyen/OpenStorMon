import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, OneToOne, PrimaryGeneratedColumn, OneToMany } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { Status, StatusType } from './healthStatus.entity';

const hsVersion = 'v' + 1;

@Entity({ name: 'health_status_history', synchronize: false })
export class HealthStatusHistory {
  @PrimaryGeneratedColumn()
  health_status_history_id: number;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.health_status_history, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @Column()
  item_id: string;

  @Column({
    type: 'enum',
    enum: Status,
    enumName: `hs_${hsVersion}`,
    default: Status.UNKNOWN,
  })
  status: Status;

  @Column({
    nullable: true
  })
  reason?: string;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamp with time zone'
  })
  readonly createdAt?: Date;

  @Column({
    nullable: true,
    name: 'ended_at',
    type: 'timestamp with time zone'
  })
  endedAt?: Date;

  @Column({
    enum: StatusType,
    enumName: `status_type`,
    default: 'health',
  })
  type: StatusType;

  @Column({
    name: "alerted",
    type: "boolean",
    default: null,
    nullable: true
  })
  alerted: boolean;

  @Column({
    name: "silent",
    type: "boolean",
    default: false,
    nullable: false
  })
  silent: boolean;

  @Column({
    name: "start_triggers",
    type: "text",
    array: true,
    default: null,
    nullable: true
  })
  startTriggers?: string[];

  @Column({
    name: "end_triggers",
    type: "text",
    array: true,
    default: null,
    nullable: true
  })
  endTriggers?: string[];
}
