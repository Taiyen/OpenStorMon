import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn, PrimaryGeneratedColumn, Index } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'events', synchronize: false })
@Index(["item_id", "type", "time"])
export class Event {
  @PrimaryGeneratedColumn()
  event_id: number;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem._events, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @Column()
  item_id: string;

  @Column()
  type: string;

  @PrimaryColumn({
    type: 'timestamp with time zone'
  })
  time: Date;

  @Column("text", { array: true })
  data: string[];
}
