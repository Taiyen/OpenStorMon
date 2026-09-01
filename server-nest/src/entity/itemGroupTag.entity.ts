import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { ItemGroup } from './itemGroup.entity';
import { TagValue } from './tagValue.entity';

@Entity({ name: 'item_group_tags', synchronize: false })
export class ItemGroupTag {

  @ManyToOne(() => ItemGroup, (itemGroup) => itemGroup.tags, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_group_id' })
  _item_group?: ItemGroup;

  @PrimaryColumn()
  item_group_id: string;

  @ManyToOne(() => TagValue, (tag) => tag.item_group_tags, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'tag_value_id' })
  _tag?: TagValue;

  @PrimaryColumn()
  tag_value_id: string;

  @Column({
    default: false
  })
  exclude: boolean;
}
