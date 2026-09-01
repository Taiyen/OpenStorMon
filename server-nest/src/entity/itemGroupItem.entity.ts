import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { ItemGroup } from './itemGroup.entity';

@Entity({ name: 'item_group_items', synchronize: false })
export class ItemGroupItem {

  @ManyToOne(() => ItemGroup, (itemGroup) => itemGroup.items, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_group_id' })
  _item_group?: ItemGroup;

  @PrimaryColumn()
  item_group_id: string;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.item_group_items, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @Column({
    default: false
  })
  exclude: boolean;
}
