import { ProcessInfo } from '@dto/processSnapshot.dto';
import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'process_snapshots', synchronize: false })
export class ProcessSnapshot {
  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.process_snapshots, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn({ type: 'timestamp with time zone' })
  timestamp: Date;

  @Column({ nullable: true })
  reason?: string;

  @Column({ type: 'jsonb' })
  processes: ProcessInfo[];
}
