import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'item_properties', synchronize: false })
export class ItemProperty {
  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.properties, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn()
  property_name: string;

  @Column({ nullable: true })
  property_value: string;
}
