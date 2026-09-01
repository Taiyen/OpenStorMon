import { RuleType } from '../common/aclResponse.dto';
import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, JoinColumn } from 'typeorm';
import { Group } from './group.entity';
import { RULE_TYPE } from '@xormon/common/constants/aclResponse.constants';
import { ObjectItem } from './objectItem.entity';
import { HwType } from './hwType.entity';
import { Subsystem } from './subsystem.entity';
import { Class } from './class.entity';

@Entity({ name: 'acl', synchronize: false })
export class ACL {
  @PrimaryGeneratedColumn('uuid')
  rule_id: string;

  @ManyToOne(() => Group, (group) => group.group_id, { nullable: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: "groupGroupId", referencedColumnName: "group_id" })
  group: Group;
  @Column({ name: "groupGroupId", nullable: true })
  groupGroupId: string;

  @Column({
    type: 'enum',
    enum: RULE_TYPE,
  })
  type: RuleType;

  @ManyToOne(() => ObjectItem, (oi) => oi.item_id, { nullable: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: "item_id", referencedColumnName: "item_id" })
  objectItem: ObjectItem;
  @Column({ name: "item_id", nullable: true })
  objectItemId: string;

  @ManyToOne(() => HwType, (hwt) => hwt.hw_type, { nullable: true })
  @JoinColumn({ name: "hw_type", referencedColumnName: "hw_type" })
  hwType: HwType;
  @Column({ name: "hw_type", nullable: true })
  hwTypeId: string;

  @ManyToOne(() => Subsystem, (s) => s.subsystem, { nullable: true })
  @JoinColumn([
    { name: "hw_type", referencedColumnName: "hw_type" },
    { name: "subsystem", referencedColumnName: "subsystem" }
  ])
  subsystem: Subsystem;
  @Column({ name: "subsystem", nullable: true })
  subsystemId: string;

  @ManyToOne(() => Class, (c) => c._class, { nullable: true })
  @JoinColumn({ name: "_class", referencedColumnName: "_class" })
  _class: Class;
  @Column({ name: "_class", nullable: true })
  _classId: string;
}
