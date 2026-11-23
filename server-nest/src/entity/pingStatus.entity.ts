import { Entity, Column, PrimaryColumn, CreateDateColumn, UpdateDateColumn, ManyToOne, JoinColumn, OneToOne } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { Status } from './healthStatus.entity';

@Entity({ name: 'ping_status', synchronize: false })
export class PingStatus {
  @ManyToOne(() => ObjectItem, (object_item) => object_item.health_status)
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn()
  ip_address: string;

  @Column({
    type: 'enum',
    enum: Status,
    enumName: `hs_v1`,
    default: Status.UNKNOWN,
  })
  status: Status;

  @Column()
  label: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  readonly updatedAt?: Date;
}
