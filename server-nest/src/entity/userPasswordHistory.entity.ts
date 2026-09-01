import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from './user.entity';

@Entity({ name: 'user_password_history', synchronize: false })
export class UserPasswordHistory {
  @PrimaryGeneratedColumn()
  user_password_history_id: number;

  @Column()
  user_id: number;

  @ManyToOne(() => User, (user) => user.password_history, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  _user?: User;

  @Column({ name: 'password_hash' })
  password_hash: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;
}
