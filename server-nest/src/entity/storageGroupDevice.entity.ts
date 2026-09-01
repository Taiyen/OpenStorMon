import { Entity, Column, PrimaryColumn, CreateDateColumn, ManyToOne, JoinColumn, PrimaryGeneratedColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { StorageGroup } from './storageGroup.entity';

@Entity({ name: 'storage_group_devices', synchronize: false })
export class StorageGroupDevice {
  @ManyToOne(() => StorageGroup, (storageGroup) => storageGroup.storage_group_devices, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'storage_group_id' })
  _storage_group?: ObjectItem;

  @PrimaryColumn()
  storage_group_id: string;

  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.storage_group_devices, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;
}
