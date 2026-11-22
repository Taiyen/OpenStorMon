import { Column, Entity, JoinColumn, ManyToOne, OneToMany, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { DashboardGraphOptions } from '../common/dashboard.dto';
import { DashboardAlert } from './dashboardAlert.entity';
import { DashboardCustomGraph } from './dashboardCustomGraph.entity';
import { DashboardGroup } from './dashboardGroup.entity';
import { DashboardPageItem } from './dashboardPageItem.entity';

@Entity({ name: 'dashboard_items', synchronize: false })
export class DashboardItem {
  @PrimaryGeneratedColumn('uuid')
  dashboard_item_id: string;

  @Column()
  dashboard_group_id: string;

  @ManyToOne(() => DashboardGroup, (dashboard_group) => dashboard_group.dashboard_items, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'dashboard_group_id' })
  dashboard_group: DashboardGroup;

  @Column()
  width: number;

  @Column()
  height: number;

  @Column()
  x: number;

  @Column()
  y: number;

  @Column({
    default: 'graph'
  })
  type: string;

  @OneToOne(() => DashboardCustomGraph, (dashboardCustomGraph) => dashboardCustomGraph._dashboard_item)
  _custom_graph?: DashboardCustomGraph;

  @OneToOne(() => DashboardPageItem, (dashboardPageItem) => dashboardPageItem._dashboard_item)
  _page_item?: DashboardPageItem;

  @OneToMany(() => DashboardAlert, (dashboardAlert) => dashboardAlert._dashboard_item)
  _alerts?: DashboardAlert[];

  @Column('jsonb', { nullable: true })
  options: DashboardGraphOptions;
}
