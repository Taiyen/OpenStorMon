import { Entity, Column, UpdateDateColumn, PrimaryGeneratedColumn, CreateDateColumn, Index, OneToMany, ManyToOne, JoinColumn } from 'typeorm';
import { User } from './user.entity';

@Entity({ name: 'tags', synchronize: false })
export class Tag {
    @PrimaryGeneratedColumn('uuid')
    tag_id: string;

    @Column()
    @Index({ unique: true })
    label: string;

    @Column({nullable: true})
    user_id: number;

    @ManyToOne(() => User, (user) => user.created_tags, { cascade: true, onDelete: 'CASCADE' })
    @JoinColumn({ name: 'user_id' })
    created_by?: User;

    @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
    createdAt?: string;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
    updatedAt?: string;

    @Column({ default: false })
    include_self: boolean;

}