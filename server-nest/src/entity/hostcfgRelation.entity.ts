import { CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { HostCfg } from './hostcfg.entity';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'hostcfg_relations', synchronize: false })
export class HostcfgRelation {
  @ManyToOne(() => HostCfg, (hostCfg) => hostCfg.relations, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'hostcfg_id' })
  _hostcfg?: HostCfg;

  @PrimaryColumn()
  hostcfg_id: string;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.hostcfg_relations, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  readonly updatedAt?: Date;
}
