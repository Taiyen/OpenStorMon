import { Entity, Column, PrimaryColumn, OneToOne, JoinColumn, ManyToOne } from 'typeorm';
import { HeatmapTier } from './heatmapTier.entity';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'heatmap_tier_items', synchronize: false })
export class HeatmapTierItem {
  @ManyToOne(() => HeatmapTier, (heatmap_tier) => heatmap_tier._heatmap_tier_items, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'heatmap_tier_id' })
  _heatmap_tier?: HeatmapTier;

  @Column()
  heatmap_tier_id: string;

  @OneToOne((type) => ObjectItem, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;
}
