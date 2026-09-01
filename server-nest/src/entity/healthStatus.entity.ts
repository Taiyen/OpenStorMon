import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, OneToOne } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

export enum Status {
  OK = 'ok',
  WARNING = 'warning',
  ERROR = 'error',
  UNKNOWN = 'unknown',
  IGNORED = 'ignored',
  TEST = 'test',
}

export enum StatusType {
  HEALTH = 'health',
  DATA = 'data',
  CONNECTION = 'connection',
  PING = 'ping'
}

export class StatusPriority {
  priority = {
    [Status.OK]: 1,
    [Status.WARNING]: 2,
    [Status.ERROR]: 3,
    [Status.UNKNOWN]: 1,
  };
  constructor() {
    this.priority[Status.OK] = 1;
    this.priority[Status.WARNING] = 2;
    this.priority[Status.ERROR] = 3;
    this.priority[Status.UNKNOWN] = 1;
  }
}

const hsVersion = 'v' + 1;

@Entity({ name: 'health_status', synchronize: false })
export class HealthStatus {
  @ManyToOne(() => ObjectItem, (object_item) => object_item.health_status)
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn({
    enum: StatusType,
    enumName: `status_type`,
    default: 'health',
  })
  type: StatusType;

  @Column({
    type: 'enum',
    enum: Status,
    enumName: `hs_${hsVersion}`,
    default: Status.UNKNOWN,
  })
  status: Status;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  readonly updatedAt?: Date;

  @Column({
    nullable: true
  })
  data?: string;
}
