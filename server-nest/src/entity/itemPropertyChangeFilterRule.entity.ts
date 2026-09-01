import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn, CreateDateColumn, PrimaryGeneratedColumn, OneToOne } from 'typeorm';
import { Class } from './class.entity';
import { HwType } from './hwType.entity';
import { ItemGroup } from './itemGroup.entity';
import { ItemPropertyChangeFilter } from './itemPropertyChangeFilter.entity';

@Entity({ name: 'item_property_change_filter_rules', synchronize: false })
export class ItemPropertyChangeFilterRule {
  @PrimaryGeneratedColumn('uuid')
  filter_rule_id: string;

  @ManyToOne(() => ItemPropertyChangeFilter, (itemPropertyChangeFilter) => itemPropertyChangeFilter.rules, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'filter_id' })
  _filter?: ItemPropertyChangeFilter;
    
  @Column()
  filter_id: string;

  @ManyToOne(() => Class, (_class) => _class.itemPropertyChangeFilterRules, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'class' })
  _class?: Class;

  @Column({
    nullable: true,
  })
  class: string;

  @ManyToOne(() => HwType, (hwType) => hwType.itemPropertyChangeFilterRules, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  _hw_type?: HwType;

  @Column({
    nullable: true,
  })
  hw_type: string;

  @Column({
    nullable: true,
  })
  subsystem: string;

  @OneToOne(() => ItemGroup, (itemGroup) => itemGroup.itemPropertyChangeFilterRules)
  @JoinColumn({ name: 'item_group_id' })
  _item_group?: ItemGroup;

  @Column({
    nullable: true,
  })
  item_group_id: string;

  @Column("text", { array: true })
  properties: string[];
}
