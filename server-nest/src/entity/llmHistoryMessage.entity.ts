import { Column, CreateDateColumn, Entity, JoinColumn, JoinTable, ManyToMany, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { User } from './user.entity';
import { LLMHistory } from './llmHistory.entity';


@Entity({ name: 'llm_history_messages', synchronize: false })
export class LLMHistoryMessage {
  @PrimaryGeneratedColumn()
  llm_history_message_id: number;

  @ManyToOne(() => LLMHistory, (llmHistory) => llmHistory.messages, { cascade: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'llm_history_id' })
  _llmHistory?: LLMHistory;

  @Column()
  llm_history_id: number;

  @Column()
  message: string;

  @Column()
  role: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;
}
