import { Entity, Column, UpdateDateColumn, PrimaryGeneratedColumn, CreateDateColumn, Index, OneToMany, ManyToOne, JoinColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { TagValue } from './tagValue.entity';

@Entity({ name: 'tag_value_items', synchronize: false })
export class TagValueItem {
    @PrimaryGeneratedColumn('uuid')
    tag_value_item_id: string;

    @Column()
    item_id: string;

    @ManyToOne(() => ObjectItem, (objectItem) => objectItem.tag_value_items, { cascade: true, onDelete: 'CASCADE', onUpdate: 'CASCADE' })
    @JoinColumn({ name: 'item_id' })
    _item?: ObjectItem;

    @Column()
    tag_value_id: string;

    @ManyToOne(() => TagValue, (tagValue) => tagValue.tag_value_id, { cascade: true, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'tag_value_id' })
    tagValue?: TagValue;

    @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
    createdAt?: string;
}

  