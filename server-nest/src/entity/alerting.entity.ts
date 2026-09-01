import { ALERT_LEVEL } from '@xormon/common/constants/alerting.constants';
import { Column, Entity, JoinColumn, JoinTable, ManyToMany, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { AlertingGroup } from './alertingGroup.entity';
import { MailGroup } from './mailGroup.entity';
import { AlertingLaunch } from './alertingLaunch.entity';
import { AlertIntegrations } from '@xormon/common/elements/alert.elements';
import { AlertingIntegrationAlert } from './alertingIntegrationAlert.entity';
import { AlertingData, AlertLevel, DetectionMode, PredictiveModel } from '@xormon/common/alerting.dto';
import { Status } from '@xormon/common/healthStatus.dto';
import { ZabbixIntegrationAlert } from './zabbixIntegrationAlert.entity';

@Entity({ name: 'alerting', synchronize: false })
export class Alerting {
  @PrimaryGeneratedColumn('uuid')
  alerting_id: string;

  @ManyToOne(() => AlertingGroup, (alertingGroup) => alertingGroup.alerts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'alerting_group_id' })
  _alerting_group: AlertingGroup;

  @Column()
  alerting_group_id: string;

  @Column()
  metric: string;

  @Column({ type: 'float8' })
  limit: number;

  @Column({ nullable: true })
  peak: number;

  @Column({ nullable: true })
  repeat: number;

  @Column({
    nullable: true,
  })
  exclude_start: number;

  @Column({
    nullable: true,
  })
  exclude_end: number;

  @Column({
    nullable: true,
  })
  ignore_start: number;

  @Column({
    nullable: true,
  })
  ignore_end: number;

  @Column({
    type: 'enum',
    enum: ALERT_LEVEL,
    default: ALERT_LEVEL.undefined,
  })
  level: AlertLevel;

  @Column({
    nullable: true,
  })
  triggered: number;

  @Column({
    nullable: false,
    type: 'jsonb',
    default: "'{}'::jsonb"
  })
  integrations: AlertIntegrations;

  @Column({ type: 'boolean', default: true, name: 'limit_greater_than' })
  limitGreaterThan: boolean = true;

  @Column({
    nullable: true,
    name: "detection_mode"
  })
  detectionMode: DetectionMode;

  @Column({
    nullable: true,
    name: "sensitivity"
  })
  sensitivity: number;

  @Column({
    nullable: true,
    name: "status"
  })
  status: Status;

  @Column({
    nullable: true,
    default: null,
    name: "anomaly_last_alert"
  })
  anomalyLastAlert: string;

  @Column({
    nullable: false,
    type: 'jsonb',
    default: "'[]'::jsonb",
    name: "property_keys"
  })
  property_keys: string[];

  @ManyToMany(() => MailGroup)
  @JoinTable({
    name: 'alerting_mail_groups',
    joinColumn: {
      name: 'alerting_id',
      referencedColumnName: 'alerting_id',
    },
    inverseJoinColumn: {
      name: 'mail_group_id',
      referencedColumnName: 'mail_group_id',
    },
  })
  mail_groups: MailGroup[];

  @Column({
    type: 'timestamp with time zone',
    default: null,
    nullable: true
  })
  checked_until: Date | null;

  @Column({
    nullable: true,
    name: "predictive_model"
  })
  predictiveModel: PredictiveModel;

  @Column({
    nullable: true,
    name: "days_to_threshold"
  })
  daysToThreshold: number;

  @Column({
    default: 0,
    nullable: false,
    name: "run_at"
  })
  runAt: number;

  @OneToMany(() => AlertingLaunch, (alertingLaunch) => alertingLaunch._alerting)
  alerting_launches?: AlertingLaunch[]

  @OneToMany(() => AlertingIntegrationAlert, (alertingIntegrationAlert) => alertingIntegrationAlert._alerting)
  _alerting_integrations?: AlertingIntegrationAlert[]

  @OneToMany(() => ZabbixIntegrationAlert, (zabbixIntegrationAlert) => zabbixIntegrationAlert._alerting)
  _zabbix_integrations?: ZabbixIntegrationAlert[]
}
