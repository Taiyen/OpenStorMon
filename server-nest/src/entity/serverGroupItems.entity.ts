import { Entity, Column, PrimaryGeneratedColumn, OneToMany, ManyToOne, JoinColumn, PrimaryColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';
import { ObjectItem } from './objectItem.entity';
import { ServerGroup } from './serverGroup.entity';

@Entity({ name: 'server_group_items', synchronize: false })
export class ServerGroupItems {
    @PrimaryColumn()
    server_group_id: string;

    @PrimaryColumn()
    item_id: string;

    @ManyToOne(() => ServerGroup, (serverGroup) => serverGroup.server_group_items, { cascade: true, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'server_group_id' })
    _server_group?: ServerGroup;

    @ManyToOne(() => ObjectItem, (objectItem) => objectItem.server_group_items, { cascade: true, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'item_id' })
    _item?: ObjectItem;

    @Column({name: "is_primary"})
    isPrimary: boolean

    @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
    readonly createdAt?: Date;
}
