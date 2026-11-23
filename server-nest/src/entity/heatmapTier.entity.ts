import { Entity, Column, PrimaryColumn, PrimaryGeneratedColumn, OneToMany } from 'typeorm';
import { HeatmapTierItem } from './heatmapTierItem.entity';
import { HeatmapTierInterval } from '@common/elements/heatmapTier.elements'

@Entity({ name: 'heatmap_tiers', synchronize: false })
export class HeatmapTier {
  @PrimaryGeneratedColumn('uuid')
  heatmap_tier_id: string;

  @Column()
  label: string;

  @Column()
  limit_pool: number;

  @Column()
  limit_volume: number;

  @Column({ type: 'jsonb' })
  read_intervals: HeatmapTierInterval[];

  @Column({ type: 'jsonb' })
  write_intervals: HeatmapTierInterval[];

  @OneToMany(() => HeatmapTierItem, (heatmap_tier_item) => heatmap_tier_item._heatmap_tier)
  _heatmap_tier_items?: HeatmapTierItem[];
}
