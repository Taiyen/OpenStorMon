import { Entity, Column, PrimaryGeneratedColumn, ManyToOne, JoinColumn, Generated, BeforeInsert, OneToOne } from 'typeorm';
import { DashboardGroup } from './dashboardGroup.entity';
import { DashboardCustomGraph } from "./dashboardCustomGraph.entity";
import { DashboardPageItem } from "./dashboardPageItem.entity";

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

  @Column('jsonb', { nullable: true })
  options: {
    per_item_width: number;
    per_item_height: number;
  };
}
