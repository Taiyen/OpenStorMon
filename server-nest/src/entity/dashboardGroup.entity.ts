import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, JoinColumn, OneToMany, Generated } from 'typeorm';
import { Dashboard } from './dashboard.entity';
import { DashboardItem } from './dashboardItem.entity';

@Entity({ name: 'dashboard_groups', synchronize: false })
export class DashboardGroup {
  @PrimaryGeneratedColumn('uuid')
  dashboard_group_id: string;

  @Column()
  dashboard_id: string;

  @ManyToOne(() => Dashboard, (dashboard) => dashboard.dashboard_groups, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'dashboard_id' })
  dashboard: Dashboard;

  @Column()
  label: string;

  @Column()
  width: number;

  @Column()
  height: number;

  @Column()
  x: number;

  @Column()
  y: number;

  @OneToMany(() => DashboardItem, (dashboard_item) => dashboard_item.dashboard_group)
  dashboard_items: DashboardItem[];
}
