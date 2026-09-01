import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, JoinColumn, ManyToMany, JoinTable } from 'typeorm';
import { User } from './user.entity';
import { CustomTask } from './customTask.entity';
import { HwEventDeviceGroup } from './deviceGroupHwAlerting.entity';
import { Group } from './group.entity';

@Entity({ name: 'mail_groups', synchronize: false })
export class MailGroup {
  @PrimaryGeneratedColumn({})
  mail_group_id: number;

  @Column()
  label: string;

  @Column({ type: 'jsonb' })
  mails;

  @Column({ nullable: true })
  user_id: number;

  @Column({ default: true })
  send_ok: boolean;

  @Column({ default: false })
  include_tags: boolean;

  @Column({ default: false })
  send_per_item: boolean;

  @ManyToOne(() => User, (user) => user.mailGroups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group._mail_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;

  @ManyToMany(() => CustomTask, (customTask) => customTask.custom_task_id, { cascade: true, onDelete: 'CASCADE' })
  customTasks?: CustomTask[]

  /*  @ManyToMany(() => HwEventDeviceGroup)
   @JoinTable({
     name: 'device_group_hw_alerting_mail_group',
     inverseJoinColumn: {
       name: 'device_group_id',
       referencedColumnName: 'device_group_id',
     },
     joinColumn: {
       name: 'mail_group_id',
       referencedColumnName: 'mail_group_id',
     },
   })
   hwEventDeviceGroups?: HwEventDeviceGroup[]; */

  @ManyToMany(() => HwEventDeviceGroup, (hwEventDeviceGroup) => hwEventDeviceGroup.mail_groups)
  hwEventDeviceGroups: HwEventDeviceGroup[];
}
