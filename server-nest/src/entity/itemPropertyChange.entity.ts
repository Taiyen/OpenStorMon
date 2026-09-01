import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn, CreateDateColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'item_property_changes', synchronize: false })
export class ItemPropertyChange {
  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.property_changes, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn()
  property_name: string;

  @Column({ nullable: true })
  old_value: string;

  @Column({ nullable: true })
  new_value: string;
  
  @CreateDateColumn({ name: 'timestamp', type: 'timestamp with time zone' })
  @PrimaryColumn()
  readonly timestamp?: Date;
}
