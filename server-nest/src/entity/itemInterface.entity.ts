import { Entity, Column, ManyToOne, JoinColumn, PrimaryGeneratedColumn, OneToMany, Index, Unique, PrimaryColumn, ManyToMany, JoinTable, UpdateDateColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { ItemIp } from './itemIp.entity';

@Entity({ name: 'item_interfaces', synchronize: false })
@Index(['mac'])
@Index(['item_id'])
export class ItemInterface {
  @ManyToOne(() => ObjectItem, (objectItem) => objectItem._interfaces, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem._item_interface, { cascade: true, onDelete: 'SET NULL', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'interface_item_id' })
  _interface_item?: ObjectItem;

  @Column({ nullable: true })
  interface_item_id: string;

  @Column()
  interface_name: string;

  @PrimaryColumn({ type: 'macaddr' })
  mac: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  updated_at?: string;

  @ManyToMany(() => ItemIp, (ip) => ip._interfaces)
  @JoinTable({
    name: "item_interface_ips",
    joinColumns: [
      { name: "item_id", referencedColumnName: "item_id" },
      { name: "mac", referencedColumnName: "mac" },
    ],
    inverseJoinColumns: [
      { name: "item_id", referencedColumnName: "item_id" },
      { name: "ip", referencedColumnName: "ip" },
    ],
  })
  _ips: ItemIp[];
}
