import { Column, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn } from 'typeorm';
import { DashboardItem } from "./dashboardItem.entity";
import { GRAPH_INTERVAL } from "../common/constants/pageResponse.constants";
import { GraphInterval } from "../common/pageResponse.dto";

export const intervalEnumsVersion = 'v' + 1;

@Entity({ name: 'dashboard_page_items', synchronize: false })
export class DashboardPageItem {
  @PrimaryGeneratedColumn('uuid')
  dashboard_page_item_id: string;

  @Column()
  url: string;

  @Column()
  tab: string;

  @Column({
    nullable: true
  })
  subtab?: string;

  @Column({
    nullable: true
  })
  tabId?: string;

  @Column({
    nullable: true
  })
  id?: string;

  @Column({
    type: 'enum',
    enum: GRAPH_INTERVAL,
    default: GRAPH_INTERVAL.year,
    enumName: `dashboard_interval_${intervalEnumsVersion}`,
    nullable: true
  })
  interval?: GraphInterval; // graph related

  @OneToOne(() => DashboardItem, (dashboardItem) => dashboardItem._page_item, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'dashboard_item_id' })
  _dashboard_item?: DashboardItem;

  @Column({
    nullable: true,
  })
  dashboard_item_id: string;
}
