import { Column, CreateDateColumn, Entity, JoinColumn, JoinTable, ManyToMany, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { User } from './user.entity';
import { LLMHistoryMessage } from './llmHistoryMessage.entity';


@Entity({ name: 'llm_history', synchronize: false })
export class LLMHistory {
  @PrimaryGeneratedColumn()
  llm_history_id: number;

  @ManyToOne(() => User, (user) => user.llmHistory, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  _user?: User;

  @Column()
  user_id: number;

  @Column()
  topic: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;
  
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
  readonly updatedAt?: Date;

  @OneToMany(() => LLMHistoryMessage, (llmHistory) => llmHistory._llmHistory)
  messages?: LLMHistoryMessage[];
}
