import { Entity, Column, PrimaryGeneratedColumn, UpdateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import { User } from './user.entity';
@Entity({ name: 'recently_searched', synchronize: false })
export class RecentlySearched {
  @PrimaryGeneratedColumn('uuid')
  recent_search_id: string;

  @Column()
  user_id: string;
  
  @ManyToOne(() => User, (user) => user.recently_searched, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  created_by?: User;

  @Column()
  search_query: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  updatedAt?: string;
}
