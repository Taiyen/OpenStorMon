import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { GRAPH_INTERVAL } from '@dto/constants/pageResponse.constants';
import { GraphInterval } from '@dto/pageResponse.dto';

const enumsVersion = 'v' + 1;

@Entity({ name: 'grafana_items', synchronize: false })
export class GrafanaItem {
  @PrimaryGeneratedColumn('uuid')
  grafana_item_uid: string;

  @Column()
  grafana_dashboard_uid: string;

  @Column()
  url: string;

  @Column()
  tab: string;

  @Column({
    nullable: true
  })
  subtab: string;

  @Column({
    type: 'enum',
    enum: GRAPH_INTERVAL,
    default: GRAPH_INTERVAL.year,
    enumName: `dashboard_interval_${enumsVersion}`,
    nullable: true
  })
  interval: GraphInterval;

  @Column({
    default: 'graph'
  })
  type: string;

  @Column({
    nullable: true
  })
  id?: string;

  @Column({
    nullable: true
  })
  tabId?: string;
}
