import { Column, Entity, JoinColumn, ManyToOne, OneToMany, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Class } from "./class.entity";
import { HwType } from "./hwType.entity";
import { ItemGroup } from "./itemGroup.entity";
import { DashboardItem } from "./dashboardItem.entity";
import { DashboardCustomGraphMetric } from "./dashboardCustomGraphMetrics.entity";
import { User } from "./user.entity";
import { GRAPH_INTERVAL } from "../common/constants/pageResponse.constants";
import { intervalEnumsVersion } from "./dashboardPageItem.entity";
import { GraphInterval } from "../common/pageResponse.dto";


@Entity({ name: 'dashboard_custom_graphs', synchronize: false })
export class DashboardCustomGraph {
  @PrimaryGeneratedColumn('uuid')
  dashboard_custom_graph_id: string;

  @Column()
  label: string;

  @ManyToOne(() => Class, (_class) => _class.dashboardCustomGraphs, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'class' })
  _class?: Class;

  @Column({
    nullable: true,
  })
  class: string;

  @ManyToOne(() => HwType, (hwType) => hwType.dashboardCustomGraphs, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hw_type' })
  _hw_type?: HwType;

  @Column({
    nullable: true,
  })
  hw_type: string;

  @Column({
    nullable: true,
  })
  subsystem: string;

  @OneToOne(() => ItemGroup, (itemGroup) => itemGroup.dashboardCustomGraph)
  @JoinColumn({ name: 'item_group_id' })
  _item_group?: ItemGroup;

  @Column({
    nullable: true,
  })
  item_group_id: string;

  @Column({ nullable: true })
  user_id: number;

  @ManyToOne(() => User, (user) => user.custom_graphs, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @OneToOne(() => DashboardItem, (dashboardItem) => dashboardItem._custom_graph, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'dashboard_item_id' })
  _dashboard_item?: DashboardItem;

  @Column({
    nullable: true,
  })
  dashboard_item_id: string;

  @Column({
    default: false,
  })
  per_item: boolean;

  @Column({
    type: 'enum',
    enum: GRAPH_INTERVAL,
    default: GRAPH_INTERVAL.day,
    enumName: `dashboard_interval_${intervalEnumsVersion}`,
    nullable: true
  })
  interval?: GraphInterval; // graph related

  @OneToMany(() => DashboardCustomGraphMetric, (dashboardCustomGraphMetric) => dashboardCustomGraphMetric._dashboard_custom_graph)
  _metrics?: DashboardCustomGraphMetric[];
}
