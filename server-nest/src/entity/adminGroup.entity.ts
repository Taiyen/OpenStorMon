import { RuleType } from '../common/adminGroups.dto';
import { Entity, Column, PrimaryColumn, PrimaryGeneratedColumn, ManyToOne } from 'typeorm';
import { Group } from './group.entity';
import { RULE_TYPE } from '@xormon/common/constants/adminGroups.constants';

@Entity({ name: 'admin_groups', synchronize: false })
export class AdminGroup {
  @PrimaryGeneratedColumn('uuid')
  rule_id: string;

  @ManyToOne(() => Group, (group) => group.group_id)
  group: Group;

  @Column({
    type: 'enum',
    enum: RULE_TYPE,
  })
  type: RuleType;

  @Column({ nullable: true })
  value?: string;

  @Column({ nullable: true })
  groupGroupId?: string;
}
