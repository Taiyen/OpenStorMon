import { TopInterval } from '../common/exporter.dto';
import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn, UpdateDateColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { TOP_INTERVAL } from '@xormon/common/constants/exporter.constants';

const enumsVersion = 'v' + 1;

@Entity({ name: 'tops', synchronize: false })
export class Top {
  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.top, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn()
  metric: string;

  @PrimaryColumn({
    type: 'enum',
    enum: TOP_INTERVAL,
    enumName: `top_interval_${enumsVersion}`,
  })
  interval: TopInterval;

  @Column({ type: 'float4' })
  avg: number;

  @Column({ type: 'float4' })
  max: number;

  @UpdateDateColumn({ name: 'updated_at' })
  readonly updatedAt?: Date;
}
