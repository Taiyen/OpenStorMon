import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn, CreateDateColumn, PrimaryGeneratedColumn, OneToOne, OneToMany } from 'typeorm';
import { User } from './user.entity';
import { Group } from './group.entity';
import { ItemPropertyChangeFilterRule } from './itemPropertyChangeFilterRule.entity';

@Entity({ name: 'item_property_change_filters', synchronize: false })
export class ItemPropertyChangeFilter {
  @PrimaryGeneratedColumn('uuid')
  filter_id: string;

  @Column()
  label: string;

  @Column({nullable: true})
  user_id: number;

  @ManyToOne(() => User, (user) => user.itemPropertyChangeFilters, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  _user?: User;

  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group.itemPropertyChangeFilters, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;

  @OneToMany(() => ItemPropertyChangeFilterRule, (itemPropertyChangeFilterRule) => itemPropertyChangeFilterRule._filter)
  rules?: ItemPropertyChangeFilterRule[];
}
