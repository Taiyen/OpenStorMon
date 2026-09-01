import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'log_aix', synchronize: false })
export class LogAix {
  @PrimaryColumn()
  sequence_number: number;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.log_aix, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @Column({
    type: 'timestamp with time zone'
  })
  time: Date;

  @Column()
  label: string;

  @Column()
  resource_name: string;

  @Column()
  resource_type: string;

  @Column()
  description: string;

  @Column({
    type: 'jsonb',
    nullable: true,
  })
  sense_data?: {};
}
