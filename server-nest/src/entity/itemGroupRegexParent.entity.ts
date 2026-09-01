import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import { ItemGroup } from './itemGroup.entity';

@Entity({ name: 'item_group_regex_parents', synchronize: false })
export class ItemGroupRegexParent {
  @PrimaryGeneratedColumn('uuid')
  item_group_regex_parent_id: string;
  
  @ManyToOne(() => ItemGroup, (itemGroup) => itemGroup.regex_parents, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_group_id' })
  _item_group?: ItemGroup;

  @PrimaryColumn()
  item_group_id: string;

  @Column()
  subsystem: string;

  @Column()
  regex: string;
}
