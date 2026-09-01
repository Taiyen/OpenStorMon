import { Entity, Column, PrimaryColumn, CreateDateColumn, ManyToOne, JoinColumn, PrimaryGeneratedColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { StorageGroup } from './storageGroup.entity';

@Entity({ name: 'storage_group_regex', synchronize: false })
export class StorageGroupRegex {
  @ManyToOne(() => StorageGroup, (storageGroup) => storageGroup.storage_group_regex, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'storage_group_id' })
  _storage_group?: ObjectItem;

  @PrimaryColumn()
  storage_group_id: string;

  @PrimaryColumn()
  regex: string;

  @CreateDateColumn({ name: 'created_at' })
  readonly createdAt?: Date;
}
