import { Column, Entity, JoinColumn, ManyToOne, OneToMany, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Alerting } from './alerting.entity';
import { Class } from './class.entity';
import { HwType } from './hwType.entity';
import { ItemGroup } from './itemGroup.entity';
import { CustomGroup } from './customGroup.entity';
import { User } from './user.entity';
import { AlertingHistory } from './alertingHistory.entity';
import { Group } from './group.entity';
import { AlertType, CustomIp } from '@xormon/common/constants/alerting.constants';
import { DashboardAlert } from "./dashboardAlert.entity";


@Entity({ name: 'alerting_groups', synchronize: false })
export class AlertingGroup {
  @PrimaryGeneratedColumn('uuid')
  alerting_group_id: string;

  @Column()
  label: string;

  @ManyToOne(() => Class, (_class) => _class.alertingGroups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'class' })
  _class?: Class;

  @Column({
    nullable: true
  })
  class: string;

  @ManyToOne(() => HwType, (hwType) => hwType.alertingGroups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  _hw_type?: HwType;

  @Column({
    nullable: true
  })
  hw_type: string;

  @Column({
    nullable: true
  })
  subsystem: string;

  @Column({
    default: false
  })
  disabled: boolean;

  @Column({
    nullable: false,
    type: 'jsonb',
    default: "'{}'::jsonb",
    name: "exclude_subnet"
  })
  excludeSubnets: string[];

  @Column({
    default: AlertType.PERFORMANCE,
    name: "alert_type"
  })
  alertType: AlertType;

  @OneToOne(() => ItemGroup, (itemGroup) => itemGroup.alertingGroup, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_group_id' })
  _item_group?: ItemGroup;

  @Column({
    nullable: true
  })
  item_group_id: string;

  @ManyToOne(() => CustomGroup, (customGroup) => customGroup.alertingGroups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'custom_group_id' })
  _custom_group?: CustomGroup;

  @Column({
    nullable: true
  })
  custom_group_id: string;

  @Column()
  user_id: number;

  @Column({
    nullable: false,
    type: 'jsonb',
    default: "'[]'::jsonb",
    name: "custom_ips"
  })
  custom_ips: CustomIp[];

  @OneToMany(() => Alerting, (alerting) => alerting._alerting_group, { cascade: true })
  alerts?: Alerting[];

  @ManyToOne(() => User, (user) => user.created_alerts, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @OneToMany(() => AlertingHistory, (alertingHistory) => alertingHistory._alerting_group, { cascade: true })
  _history?: AlertingHistory[];
  @Column({ nullable: true })
  group_id: number;

  @ManyToOne(() => Group, (group) => group._alerting_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'group_id' })
  _group?: Group;

  @OneToMany(() => DashboardAlert, (dashboardAlert) => dashboardAlert._alerting_group)
  _dashboard_alerts?: DashboardAlert[];
}
