import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from "typeorm";
import { AlertingGroup } from "./alertingGroup.entity";
import { ALERT_LEVEL } from "@xormon/common/constants/alerting.constants";
import { AlertingHistoryItem } from "./alertingHistoryItem.entity";

@Entity({ name: 'alerting_history', synchronize: false })
export class AlertingHistory {
  @PrimaryGeneratedColumn('uuid')
  alerting_history_id: string;

  @ManyToOne(() => AlertingGroup, (alertingGroup) => alertingGroup.alerts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'alerting_group_id' })
  _alerting_group: AlertingGroup;

  @Column()
  alerting_group_id: string;

  @Column()
  metric: string;

  @Column({type: 'float4'})
  limit: number;

  @Column({
    default: ALERT_LEVEL.undefined,
  })
  level: string;

  @Column({ type: 'text', array: true})
  targets: string[];

  @CreateDateColumn({ name: 'triggered_at', type: 'timestamp with time zone' })
  readonly triggeredAt?: Date;

  @OneToMany(() => AlertingHistoryItem, (alertingHistoryItem) => alertingHistoryItem._alerting_history)
  _items?: AlertingHistoryItem[];
}