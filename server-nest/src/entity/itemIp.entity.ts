import { Entity, Column, PrimaryColumn, ManyToOne, JoinColumn, Index, Unique, ManyToMany, UpdateDateColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { ItemInterface } from './itemInterface.entity';

@Entity({ name: 'item_ips', synchronize: false })
@Index(['ip'])
@Index(['item_id'])
export class ItemIp {
  @ManyToOne(() => ObjectItem, (objectItem) => objectItem._ips, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn({ type: 'inet' })
  ip: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  updated_at?: string;

  @ManyToMany(() => ItemInterface, (intf) => intf._ips)
  _interfaces: ItemInterface[];
}
