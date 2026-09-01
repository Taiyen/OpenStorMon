import { Entity, PrimaryColumn, OneToOne, JoinColumn, Column, ManyToOne, CreateDateColumn } from 'typeorm';
import { User } from './user.entity';

@Entity({ name: 'user_api_keys', synchronize: false })
export class UserApiKey {

  @PrimaryColumn()
  api_key: string;

  @PrimaryColumn()
  user_id: number; 

  @Column({
    default: "unlabeled",
    nullable: true
  })
  label: string; 

  @Column({
    default: true
  })
  isTemporary: boolean; 

  @ManyToOne(() => User, (user) => user.apiKeys, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  _user?: User;

  @Column({ type: 'timestamp with time zone', name: 'expiration_at'})
  expiration?: string;

  @CreateDateColumn({ type: 'timestamp with time zone', name: 'created_at'})
  created?: string;
}