import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, ManyToMany, JoinTable, ManyToOne, JoinColumn, OneToMany } from 'typeorm';
import { MailGroup } from './mailGroup.entity';

@Entity({ name: 'custom_task', synchronize: false })
export class CustomTask {
  @PrimaryGeneratedColumn('uuid')
  custom_task_id: string;

  @Column()
  name: string;

  @Column({ name: "file_path" })
  filePath: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
  readonly createdAt?: Date;

  @Column({ name: "last_run_at", type: 'timestamp with time zone' })
  lastRunAt?: Date;
  
  @ManyToMany(() => MailGroup, (mailGroup) => mailGroup.mail_group_id, { cascade: true, onDelete: 'CASCADE' })
  @JoinTable({ 
    name: "custom_task_mail_group_relations",
    joinColumn: {
      name: "custom_task_id",
      referencedColumnName: "custom_task_id"
    },
    inverseJoinColumn: {
      name: 'mail_group_id',
      referencedColumnName: 'mail_group_id',
    }
  })
  mailGroups?: MailGroup[]
}
