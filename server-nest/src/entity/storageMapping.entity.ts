import { Entity, PrimaryColumn, OneToOne, JoinColumn, Column, ManyToOne, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';

@Entity({ name: 'storage_mappings', synchronize: false })
export class StorageMapping {
  @ManyToOne(() => ObjectItem, (objectItem) => objectItem.mappings, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
  @JoinColumn({ name: 'item_id' })
  _item?: ObjectItem;

  @PrimaryColumn()
  item_id: string;

  @PrimaryColumn()
  wwn: string;

  @Column({
    default: false
  })
  target?: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt?: Date;
}
