import { Column, Entity, JoinColumn, ManyToOne, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { DashboardCustomGraph } from "./dashboardCustomGraph.entity";


@Entity({ name: 'dashboard_custom_graph_metrics', synchronize: false })
export class DashboardCustomGraphMetric {
  @PrimaryGeneratedColumn('uuid')
  dashboard_custom_graph_metric_id: string;

  @ManyToOne(() => DashboardCustomGraph, (dashboardCustomGraph) => dashboardCustomGraph._metrics, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'dashboard_custom_graph_id' })
  _dashboard_custom_graph?: DashboardCustomGraph;

  @Column()
  dashboard_custom_graph_id: string;

  @Column()
  metric: string;

  @Column()
  type: string;

  @Column()
  stacked: boolean;

  @Column()
  order: number;

  @Column({
    default: null
  })
  aggregation?: string;

  @Column({
    default: null
  })
  color?: string;
}
