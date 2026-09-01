import { BeforeRemove, Column, CreateDateColumn, Entity, JoinColumn, JoinTable, ManyToMany, ManyToOne, OneToMany, OneToOne, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import { MailGroup } from './mailGroup.entity';
import { Class } from './class.entity';
import { HwType } from './hwType.entity';
import { User } from './user.entity';
import { ItemGroup } from './itemGroup.entity';
import { DataSource } from 'typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { AlertIntegrations } from '@xormon/common/elements/alert.elements';
import { HwEventDeviceGroupIntegration } from './deviceGroupHwAlertingIntegration.entity';
import { HwEventDeviceGroupZabbixIntegration } from './deviceGroupHwAlertingZabbixIntegration.entity';
import { Group } from './group.entity';

@Entity({ name: 'device_group_hw_alerting', synchronize: false })
export class HwEventDeviceGroup {
  @PrimaryGeneratedColumn('uuid')
  device_group_id: string;

  @Column()
  label: string;

  @Column({ nullable: true })
  class: string;

  @Column({ nullable: true })
  hw_type: string;

  @Column({ nullable: true })
  subsystem: string;

  @Column({ default: true })
  enabled: boolean;

  @Column()
  user_id: number;

  @Column({ nullable: true })
  group_id: number;

  @Column({ nullable: true })
  item_group_id: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @Column({ nullable: true })
  include_mirrors?: boolean;

  @Column({ nullable: true })
  include_snapshots?: boolean;

  @Column({
    nullable: false,
    type: 'jsonb',
    default: "'{}'::jsonb"
  })
  integrations: AlertIntegrations;

  @OneToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  _user: User;

  @ManyToOne(() => Group, (group) => group._hw_event_device_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;

  @OneToOne(() => Class)
  @JoinColumn({ name: 'class' })
  _class: Class;

  @OneToOne(() => HwType, { nullable: true })
  @JoinColumn({ name: 'hw_type' })
  _hw_type: HwType;

  @OneToOne(() => ItemGroup, (itemGroup) => itemGroup.deviceGroup )
  @JoinColumn({ name: 'item_group_id' })
  _item_group?: ItemGroup;

  @ManyToMany(() => MailGroup, (mailGroup) => mailGroup.hwEventDeviceGroups)
  @JoinTable({
    name: 'device_group_hw_alerting_mail_group',
    joinColumn: {
      name: 'device_group_id',
      referencedColumnName: 'device_group_id',
    },
    inverseJoinColumn: {
      name: 'mail_group_id',
      referencedColumnName: 'mail_group_id',
    },
  })
  mail_groups: MailGroup[];

  @OneToMany(() => HwEventDeviceGroupIntegration, (hwEventDeviceGroupIntegration) => hwEventDeviceGroupIntegration._device_group)
  _alerting_integrations?: HwEventDeviceGroupIntegration[]

  @OneToMany(() => HwEventDeviceGroupZabbixIntegration, (hwEventDeviceGroupZabbixIntegration) => hwEventDeviceGroupZabbixIntegration._device_group)
  _zabbix_integrations?: HwEventDeviceGroupZabbixIntegration[]
}