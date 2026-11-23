import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { TagValue } from './tagValue.entity';
import { ItemGroup } from './itemGroup.entity';

@Entity({ name: 'tag_value_rules', synchronize: false })
export class TagValueRule {
    @PrimaryGeneratedColumn('uuid')
    tag_value_rule_id: string;

    @Column()
    tag_value_id: string;

    @ManyToOne(() => TagValue, (tagValue) => tagValue.tag_value_rules, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'tag_value_id' })
    tagValue?: TagValue;

    @Column()
    item_group_id: string;

    @ManyToOne(() => ItemGroup, { onDelete: 'CASCADE' })
    @JoinColumn({ name: 'item_group_id' })
    itemGroup?: ItemGroup;

    @Column()
    class: string;

    @Column({ nullable: true })
    hw_type: string;

    @Column({ nullable: true })
    subsystem: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
    createdAt?: string;
}
