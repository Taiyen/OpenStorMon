import { Entity, Column, UpdateDateColumn, PrimaryGeneratedColumn, CreateDateColumn, Index, ManyToOne, JoinColumn, OneToMany } from 'typeorm';
import { User } from './user.entity';
import { Tag } from './tag.entity';
import { ItemGroupTag } from './itemGroupTag.entity';
import { ItemGroupParentTag } from './itemGroupParentTag.entity';
import { TagValueItem } from './tagValueItem.entity';
import { TagValueRule } from './tagValueRule.entity';

@Entity({ name: 'tag_values', synchronize: false})
export class TagValue {
    @PrimaryGeneratedColumn('uuid')
    tag_value_id: string;

    @Column()
    value: string;

    @Column({nullable: true})
    user_id: number;

    @ManyToOne(() => User, (user) => user.created_tags, { cascade: true, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    created_by?: User;

    @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
    createdAt?: string;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
    updatedAt?: string;

    @Column()
    tag_id: string;

    @ManyToOne(() => Tag, (tagLabel) => tagLabel.tag_id, { cascade: true, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'tag_id' })
    tagLabel?: Tag;

    @OneToMany(() => ItemGroupTag, (itemGroupTag) => itemGroupTag._tag)
    item_group_tags?: ItemGroupTag[];

    @OneToMany(() => ItemGroupParentTag, (itemGroupParentTag) => itemGroupParentTag._tag)
    item_group_parent_tags?: ItemGroupParentTag[];

    @OneToMany(() => TagValueItem, (tagItem) => tagItem.tagValue)
    tag_items?: TagValueItem[];

    @OneToMany(() => TagValueRule, (tagValueRule) => tagValueRule.tagValue)
    tag_value_rules?: TagValueRule[];
}