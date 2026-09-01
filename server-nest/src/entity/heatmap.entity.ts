import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn, UpdateDateColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'heatmaps', synchronize: false })
export class Heatmap {
  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.heatmaps, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn()
  metric: string;

  @Column({
    nullable: true
  })
  label: string;

  @Column({
    nullable: true
  })
  device: string;

  @Column({
    nullable: true
  })
  subsystem: string;

  @Column({ type: 'float' })
  value: number;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt?: Date;
}
