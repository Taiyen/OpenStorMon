import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn, PrimaryGeneratedColumn, Index } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'logs', synchronize: false })
@Index(["item_id", "time"])
export class Log {
  @PrimaryGeneratedColumn()
  log_id: number;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.log_aix, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn({
    type: 'timestamp with time zone'
  })
  time: Date;

  @Column({ type: 'text' })
  message: string;

  @Column({
    type: 'jsonb'
  })
  metadata?: {};

  @Column()
  @Index()
  severity: string;
}
