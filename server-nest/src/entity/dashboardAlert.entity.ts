import { Column, Entity, JoinColumn, ManyToOne, OneToMany, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { DashboardItem } from "./dashboardItem.entity";
import { AlertingGroup } from "./alertingGroup.entity";


@Entity({ name: 'dashboard_alerts', synchronize: false })
export class DashboardAlert {
  @PrimaryGeneratedColumn('uuid')
  dashboard_alert_id: string;

  @ManyToOne(() => DashboardItem, (dashboardItem) => dashboardItem._alerts, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'dashboard_item_id' })
  _dashboard_item?: DashboardItem;

  @Column({
    nullable: false,
  })
  dashboard_item_id: string;

  @ManyToOne(() => AlertingGroup, (alertingGroup) => alertingGroup._dashboard_alerts, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'alerting_group_id' })
  _alerting_group?: AlertingGroup;

  @Column({
    nullable: false,
  })
  alerting_group_id: string;
}
